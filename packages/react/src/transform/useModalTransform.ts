import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { EdgeTable, EditableMesh, SelectionState, VertexWeldMap } from '@thredit/core';
import { useEditorStoreApi } from '../MeshEditorProvider';
import { useTransformStoreApi } from './TransformStoreContext';
import { TransformSession } from './transformSession';
import type { TransformOperation } from './transformStore';
import {
  dragModeOp,
  pointerRaycaster,
  screenPlaneMode,
  type DragMode,
  type LocalAxes,
} from './dragModes';
import {
  axisConstraintMode,
  canAppendNumeric,
  numericTransformOp,
  planeConstraintMode,
  SHIFT_PLANES,
  startMode,
} from './modalModes';

export interface UseModalTransformParams {
  meshRef: React.MutableRefObject<THREE.Mesh | null>;
  mesh: EditableMesh | null;
  selection: SelectionState;
  weld: VertexWeldMap | null;
  table: EdgeTable | null;
  /** Центр gizmo в мире (null — выделение пустое) */
  pivot: [number, number, number] | null;
  /** Локальные оси (orientation === 'local') или null */
  localAxes?: LocalAxes;
}

interface ModalState {
  session: TransformSession;
  op: TransformOperation;
  mode: DragMode;
}

/**
 * Раскладко-независимый символ клавиши (работает на любой раскладке
 * Windows/Mac, включая кириллицу): 'KeyG' → 'g', 'Digit3' → '3',
 * 'Minus' → '-', 'Period' → '.'. Для прочих клавиш — event.key.
 */
function eventSymbol(event: KeyboardEvent): string {
  const code = event.code;
  if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) {
    const last = code.slice(6);
    if (/^[0-9]$/.test(last)) return last;
    if (code === 'NumpadDecimal') return '.';
    if (code === 'NumpadSubtract') return '-';
  }
  if (code === 'Minus') return '-';
  if (code === 'Period') return '.';
  if (code === 'Comma') return ',';
  return event.key;
}

/**
 * Модальный режим трансформации (Blender-стиль):
 *  - G / S / R — старт перемещения / масштаба / поворота (снимок positions);
 *  - движение мыши — превью; клик/Enter — подтверждение;
 *  - Esc/ПКМ — отмена (восстановление из снимка);
 *  - X/Y/Z — ограничение по оси; Shift+X/Y/Z (перемещение) — по плоскости;
 *    повторное нажатие той же клавиши снимает ограничение;
 *  - Shift (без оси) — точное (медленное) движение ×0.1;
 *  - цифры/./- — числовой ввод; Backspace — стирание; Enter — применение
 *    точного значения (перемещение: по оси, по умолчанию X; масштаб:
 *    множитель; поворот: угол в градусах);
 *  - ',' вне операции — переключение ориентации осей Global ↔ Local.
 * Перехват клавиш — на фазе capture: Esc/системные комбинации не доходят
 * до обработчиков выделения и undo.
 */
export function useModalTransform(params: UseModalTransformParams) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as { enabled: boolean } | null;
  const editorStore = useEditorStoreApi();
  const transformStore = useTransformStoreApi();
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const stateRef = useRef<ModalState | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const trackPointer = (event: PointerEvent) => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener('pointermove', trackPointer);
    return () => window.removeEventListener('pointermove', trackPointer);
  }, []);

  useEffect(() => {
    const pointerPoint = (): { x: number; y: number } => {
      const last = lastPointerRef.current;
      if (last) return last;
      const rect = gl.domElement.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };

    const stopModal = () => {
      stateRef.current = null;
      transformStore.getState().endOperation();
      if (controls) controls.enabled = true;
    };

    const confirm = () => {
      const state = stateRef.current;
      if (!state) return;
      state.session.commit(editorStore.getState().setMesh);
      stopModal();
    };

    const cancel = () => {
      const state = stateRef.current;
      if (!state) return;
      state.session.cancel();
      stopModal();
    };

    /** Перебазировка режима по текущему указателю (без смены ограничения) */
    const rebase = (mode: DragMode | null) => {
      const state = stateRef.current;
      if (!state || !mode) return;
      state.mode = mode;
    };

    /** Ограничение по оси/плоскости с перебазировкой по текущему указателю */
    const setConstraint = (letter: string, shift: boolean) => {
      const state = stateRef.current;
      if (!state) return;
      const t = transformStore.getState();
      const pivot = paramsRef.current.pivot;
      if (!pivot) return;
      const origin = new THREE.Vector3(...pivot);
      const point = pointerPoint();
      const raycaster = pointerRaycaster(camera, gl.domElement, point.x, point.y);
      const localAxes = paramsRef.current.localAxes ?? null;

      if (shift && state.op === 'translate') {
        const plane = SHIFT_PLANES[letter];
        if (t.planeConstraint === plane) {
          t.setPlaneConstraint(null);
          rebase(screenPlaneMode(camera, origin, raycaster));
          return;
        }
        t.setPlaneConstraint(plane);
        rebase(planeConstraintMode(plane, origin, raycaster, localAxes));
        return;
      }

      if (t.axisConstraint === letter) {
        // Повторное нажатие — снять ограничение (режим по умолчанию)
        t.setAxisConstraint(null);
        rebase(startMode(state.op, origin, raycaster, camera, localAxes));
        return;
      }
      t.setAxisConstraint(letter as 'x' | 'y' | 'z');
      rebase(axisConstraintMode(state.op, letter, origin, raycaster, localAxes));
    };

    /** Точное значение из числового ввода: Enter применяет операцию */
    const confirmNumeric = (raw: string) => {
      const state = stateRef.current;
      if (!state) return;
      const value = Number.parseFloat(raw);
      if (Number.isNaN(value)) {
        cancel();
        return;
      }
      const view = new THREE.Vector3();
      camera.getWorldDirection(view);
      const t = transformStore.getState();
      const op = numericTransformOp(
        state.op,
        value,
        t.axisConstraint,
        paramsRef.current.localAxes ?? null,
        view.normalize(),
      );
      state.session.applyOp(op);
      confirm();
    };

    const KEY_START: Record<string, TransformOperation> = { g: 'translate', s: 'scale', r: 'rotate' };

    const onKeyDown = (event: KeyboardEvent) => {
      const t = transformStore.getState();
      // Раскладко-независимый символ: 'KeyG' → 'g', 'Digit3' → '3'
      const sym = eventSymbol(event);
      if (t.isModal && stateRef.current) {
        // Во время модального режима глотаем системные комбинации (undo и пр.)
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          cancel();
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopImmediatePropagation();
          const numeric = t.numericInput;
          if (numeric) confirmNumeric(numeric);
          else confirm();
          return;
        }
        if (event.key === 'Backspace') {
          event.preventDefault();
          event.stopImmediatePropagation();
          t.backspaceNumeric();
          return;
        }
        if ((sym === 'x' || sym === 'y' || sym === 'z') && !event.altKey) {
          event.preventDefault();
          event.stopImmediatePropagation();
          setConstraint(sym, event.shiftKey);
          return;
        }
        if (canAppendNumeric(t.numericInput, sym)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          t.appendNumeric(sym);
        }
        return;
      }
      // Не модальный режим: G/S/R запускают операцию над выделением,
      // ',' (запятая) переключает ориентацию осей Global ↔ Local
      if (sym === ',' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (!t.isActive) {
          t.setOrientation(t.orientation === 'global' ? 'local' : 'global');
        }
        return;
      }
      const op = KEY_START[sym];
      if (!op || event.ctrlKey || event.metaKey || event.altKey) return;
      const { mesh, selection, weld, table, meshRef, pivot } = paramsRef.current;
      if (!mesh || !weld || !table || !pivot) return;
      const session = new TransformSession({ meshRef, mesh, selection, weld, table });
      if (session.isEmpty) return;
      const point = pointerPoint();
      const raycaster = pointerRaycaster(camera, gl.domElement, point.x, point.y);
      const origin = new THREE.Vector3(...pivot);
      const mode = startMode(op, origin, raycaster, camera, paramsRef.current.localAxes ?? null);
      if (!mode) return;
      stateRef.current = { session, op, mode };
      transformStore
        .getState()
        .startOperation(session.baseMesh.positions, { isModal: true, modalOp: op });
      if (controls) controls.enabled = false;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!transformStore.getState().isModal || !stateRef.current) return;
      if (event.button === 2) {
        event.stopImmediatePropagation();
        cancel();
        return;
      }
      if (event.button === 0) {
        event.stopImmediatePropagation();
        confirm();
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const state = stateRef.current;
      if (!state || !transformStore.getState().isModal) return;
      const t = transformStore.getState();
      // Shift без оси/плоскости — точное (медленное) движение ×0.1
      const slow = event.shiftKey && !t.axisConstraint && !t.planeConstraint;
      const raycaster = pointerRaycaster(camera, gl.domElement, event.clientX, event.clientY);
      const op = dragModeOp(state.mode, raycaster, slow);
      if (!op) return;
      state.session.applyOp(op);
      // Перемещение: gizmo следует за указателем (pivot + delta)
      transformStore.getState().setGizmoDelta(op.type === 'translate' ? op.delta : null);
    };

    // capture: модальный режим перехватывает клавиши до обработчиков выделения
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [camera, gl, controls, transformStore, editorStore]);
}
