import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import type { EditableMesh, PickTarget } from '@thredit/core';
import { applyBoxPick } from '@thredit/core';
import { useEditorStore, useEditorStoreApi } from '../MeshEditorProvider';
import { isBehindCamera, makeProjector, type ScreenCoords } from '../selection/screenProject';
import type { MeshTopology } from './usePicking';

/**
 * Рамка выделения (клавиша B, этап 2).
 * Пока режим активен, орбит-контролы отключены. Drag ЛКМ рисует
 * прямоугольник; на pointerup элементы, попавшие в рамку (вершины,
 * середины рёбер, центры граней), выделяются; Shift — добавить/убрать.
 * Режим одноразовый: после применения рамка выключается, Esc — отмена.
 */
export function useBoxSelect(topology: MeshTopology | null, mesh: EditableMesh | null): void {
  const boxSelectActive = useEditorStore((s) => s.boxSelectActive);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const store = useEditorStoreApi();
  const dataRef = useRef(topology);
  dataRef.current = topology;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // На время рамки камера фиксируется
  useEffect(() => {
    if (!controls) return;
    controls.enabled = !boxSelectActive;
    return () => {
      controls.enabled = true;
    };
  }, [boxSelectActive, controls]);

  useEffect(() => {
    if (!boxSelectActive) return;
    const dom = gl.domElement;
    const container = dom.parentElement ?? dom;
    let overlay: HTMLDivElement | null = null;
    let drag: { startX: number; startY: number } | null = null;

    const localPoint = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top, w: rect.width, h: rect.height };
    };

    const ensureOverlay = (): HTMLDivElement => {
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.style.position = 'absolute';
        overlay.style.border = '1px solid #ff8800';
        overlay.style.background = 'rgba(255, 136, 0, 0.15)';
        overlay.style.pointerEvents = 'none';
        overlay.style.zIndex = '10';
        if (getComputedStyle(container).position === 'static') {
          (container as HTMLElement).style.position = 'relative';
        }
        container.appendChild(overlay);
      }
      return overlay;
    };

    const removeOverlay = () => {
      overlay?.remove();
      overlay = null;
    };

    const drawRect = (p: { x: number; y: number }) => {
      if (!drag || !overlay) return;
      overlay.style.left = `${Math.min(drag.startX, p.x)}px`;
      overlay.style.top = `${Math.min(drag.startY, p.y)}px`;
      overlay.style.width = `${Math.abs(p.x - drag.startX)}px`;
      overlay.style.height = `${Math.abs(p.y - drag.startY)}px`;
    };

    const collectInRect = (
      p: { w: number; h: number },
      minX: number,
      minY: number,
      maxX: number,
      maxY: number,
    ): PickTarget[] => {
      const topo = dataRef.current;
      if (!topo) return [];
      const projector = makeProjector(cameraRef.current, p.w, p.h);
      const coords: ScreenCoords = { x: 0, y: 0, z: 0 };
      const inside = () =>
        coords.x >= minX && coords.x <= maxX && coords.y >= minY && coords.y <= maxY;
      const targets: PickTarget[] = [];
      const lp = topo.logicalPositions;

      for (let v = 0; v < topo.weld.logicalCount; v++) {
        projector(lp[v * 3], lp[v * 3 + 1], lp[v * 3 + 2], coords);
        if (!isBehindCamera(coords) && inside()) targets.push({ type: 'vertex', vertexIndex: v });
      }
      for (const edge of topo.table.edges.values()) {
        const a = edge.a * 3;
        const b = edge.b * 3;
        projector(
          (lp[a] + lp[b]) / 2,
          (lp[a + 1] + lp[b + 1]) / 2,
          (lp[a + 2] + lp[b + 2]) / 2,
          coords,
        );
        if (!isBehindCamera(coords) && inside()) targets.push({ type: 'edge', edgeKey: edge.key });
      }
      for (let f = 0; f < topo.table.faceVertices.length; f++) {
        const verts = topo.table.faceVertices[f];
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (const logical of verts) {
          cx += lp[logical * 3];
          cy += lp[logical * 3 + 1];
          cz += lp[logical * 3 + 2];
        }
        projector(cx / 3, cy / 3, cz / 3, coords);
        if (!isBehindCamera(coords) && inside()) targets.push({ type: 'face', faceIndex: f });
      }
      return targets;
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const p = localPoint(event.clientX, event.clientY);
      drag = { startX: p.x, startY: p.y };
      const div = ensureOverlay();
      div.style.left = `${p.x}px`;
      div.style.top = `${p.y}px`;
      div.style.width = '0px';
      div.style.height = '0px';
      event.preventDefault();
    };

    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      drawRect(localPoint(event.clientX, event.clientY));
    };

    const finish = (event: PointerEvent, apply: boolean) => {
      const start = drag;
      drag = null;
      removeOverlay();
      if (!start || !apply) return;
      const p = localPoint(event.clientX, event.clientY);
      const targets = collectInRect(
        p,
        Math.min(start.startX, p.x),
        Math.min(start.startY, p.y),
        Math.max(start.startX, p.x),
        Math.max(start.startY, p.y),
      );
      const modifier = event.shiftKey ? 'toggle' : 'set';
      const topo = dataRef.current;
      const next = applyBoxPick(
        store.getState().selection,
        targets,
        modifier,
        topo ? topo.table.quadMate : null,
      );
      store.setState({ selection: next, boxSelectActive: false });
    };

    const onUp = (event: PointerEvent) => finish(event, true);

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      drag = null;
      removeOverlay();
    };
  }, [boxSelectActive, gl, store, mesh]);
}