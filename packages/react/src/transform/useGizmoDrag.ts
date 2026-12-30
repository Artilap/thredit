import { useCallback, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { EdgeTable, EditableMesh, SelectionState, VertexWeldMap } from '@thredit/core';
import { useEditorStoreApi } from '../MeshEditorProvider';
import { useTransformStoreApi } from './TransformStoreContext';
import { TransformSession } from './transformSession';
import {
  axisDir,
  axisMode,
  dragModeOp,
  planeMode,
  planeNormal,
  pointerRaycaster,
  rotateMode,
  scaleAxisMode,
  scaleUniformMode,
  screenPlaneMode,
  type DragMode,
  type GizmoGrabHandler,
  type GrabTarget,
  type LocalAxes,
} from './dragModes';

export type { GizmoAxis, GizmoPlane, GizmoGrabHandler, GrabTarget } from './dragModes';

/** Параметры перетаскивания ручек gizmo */
export interface UseGizmoDragParams {
  meshRef: React.MutableRefObject<THREE.Mesh | null>;
  /** null — меш отсутствует (перетаскивание игнорируется) */
  mesh: EditableMesh | null;
  selection: SelectionState;
  weld: VertexWeldMap | null;
  table: EdgeTable | null;
  /** Центр gizmo в мире (null — выделение пустое) */
  pivot: [number, number, number] | null;
  /** Локальные оси (orientation === 'local') или null */
  localAxes?: LocalAxes;
}

interface DragState {
  session: TransformSession;
  mode: DragMode;
}

const AXIS_ORDINAL = { x: 0, y: 1, z: 2 } as const;

/**
 * Перетаскивание ручек gizmo: захват (pointer down), превью трансформации
 * выделения в реальном времени (только position-атрибут + needsUpdate) и
 * подтверждение по pointer up коммитом нового иммутабельного EditableMesh.
 * Ограничение по оси/плоскости задаётся самой захваченной ручкой.
 * OrbitControls отключается на время перетаскивания.
 */
export function useGizmoDrag(params: UseGizmoDragParams) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as { enabled: boolean } | null;
  const editorStore = useEditorStoreApi();
  const transformStore = useTransformStoreApi();
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const dragRef = useRef<DragState | null>(null);

  const onPointerMove = useCallback(
    (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const raycaster = pointerRaycaster(camera, gl.domElement, event.clientX, event.clientY);
      const op = dragModeOp(drag.mode, raycaster);
      if (!op) return;
      drag.session.applyOp(op);
      // Перемещение: gizmo следует за указателем (pivot + delta)
      transformStore.getState().setGizmoDelta(op.type === 'translate' ? op.delta : null);
    },
    [camera, gl, transformStore],
  );

  const onPointerUp = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    drag.session.commit(editorStore.getState().setMesh);
    transformStore.getState().endOperation();
    dragRef.current = null;
    if (controls) controls.enabled = true;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
  }, [transformStore, editorStore, controls, onPointerMove]);

  /** Захват ручки: ось, плоскость, экран, масштаб или вращение */
  const onGrab = useCallback<GizmoGrabHandler>(
    (target: GrabTarget, event: ThreeEvent<PointerEvent>) => {
      const { mesh, selection, weld, table, pivot, localAxes, meshRef } = paramsRef.current;
      if (!pivot || !mesh || !weld || !table || dragRef.current) return;
      const origin = new THREE.Vector3(...pivot);
      const raycaster = pointerRaycaster(camera, gl.domElement, event.clientX, event.clientY);

      const mode = grabMode(target, origin, raycaster, camera, localAxes ?? null);
      if (!mode) return;

      const session = new TransformSession({ meshRef, mesh, selection, weld, table });
      if (session.isEmpty) return;
      dragRef.current = { session, mode };
      transformStore
        .getState()
        .startOperation(session.baseMesh.positions, { draggedHandle: JSON.stringify(target) });
      if (controls) controls.enabled = false;
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [camera, gl, controls, transformStore, onPointerMove, onPointerUp],
  );

  return onGrab;
}

/** Drag-режим, соответствующий захваченной ручке (null — захват невозможен) */
function grabMode(
  target: GrabTarget,
  origin: THREE.Vector3,
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  localAxes: LocalAxes,
): DragMode | null {
  switch (target.kind) {
    case 'axis':
      return axisMode(origin, axisDir(target.axis, localAxes), raycaster);
    case 'plane':
      return planeMode(origin, planeNormal(target.plane, localAxes), raycaster);
    case 'screen':
      return screenPlaneMode(camera, origin, raycaster);
    case 'scaleAxis':
      return scaleAxisMode(
        origin,
        axisDir(target.axis, localAxes),
        AXIS_ORDINAL[target.axis],
        raycaster,
        localAxes ?? undefined,
      );
    case 'scaleUniform':
      return scaleUniformMode(camera, origin, raycaster);
    case 'rotateAxis':
      return rotateMode(origin, axisDir(target.axis, localAxes), raycaster);
    case 'rotateView': {
      const normal = new THREE.Vector3();
      camera.getWorldDirection(normal);
      return rotateMode(origin, normal.normalize(), raycaster);
    }
  }
}
