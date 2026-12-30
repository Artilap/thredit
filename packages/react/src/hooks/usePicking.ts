import { useCallback, useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { EdgeTable, PickTarget, VertexWeldMap } from '@thredit/core';
import {
  applyEdgeLoopPick,
  applyFaceRingPick,
  applyPick,
  clearSelection,
} from '@thredit/core';
import { useEditorStoreApi } from '../MeshEditorProvider';
import { useTransformStore, useTransformStoreApi } from '../transform/TransformStoreContext';
import { nearestQuadEdgeToCursor } from '../selection/nearestQuadEdge';
import {
  distanceToSegmentPx,
  isBehindCamera,
  makeProjector,
  type ScreenCoords,
} from '../selection/screenProject';

export type HoverTarget = PickTarget;

/** Вершина «выигрывает» у ребра/грани в пределах этого радиуса от курсора */
export const VERTEX_PICK_THRESHOLD_PX = 10;
/** Порог попадания в ребро */
export const EDGE_PICK_THRESHOLD_PX = 8;
/** Троттлинг hover-пикинга (правило: не чаще 50 мс) */
const HOVER_THROTTLE_MS = 50;
/** Смещение курсора между down и up больше этого — это драг камеры, не клик */
const CLICK_MAX_DELTA_PX = 4;

export interface MeshTopology {
  positions: Float32Array;
  weld: VertexWeldMap;
  table: EdgeTable;
  logicalPositions: Float32Array;
}

export interface UsePickingParams {
  meshRef: React.MutableRefObject<THREE.Mesh | null>;
  /** null, пока топология не построена */
  topology: MeshTopology | null;
}

export interface UsePickingResult {
  hover: HoverTarget | null;
}

/**
 * Единый hover-пикинг без переключения режимов (решение этапа 2).
 * Приоритет: вершина (>10px) > ребро (>8px) > грань (raycast).
 * Клик — set, Shift+клик — toggle, Alt+клик по ребру — цепочка
 * соприкасающихся рёбер, Alt+клик по грани — кольцо граней (направление —
 * по ближайшему к месту клика граничному ребру квада: сектор или кольцо),
 * клик по фону — снять всё. Грань выделяется целиком квадом, а треугольник
 * торца (веера крышки цилиндра/конуса) — целиком веером. Raycast — только
 * в обработчиках событий.
 */
export function usePicking({ meshRef, topology }: UsePickingParams): UsePickingResult {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const store = useEditorStoreApi();
  const transformStore = useTransformStoreApi();
  const [hover, setHover] = useState<HoverTarget | null>(null);
  const lastMoveAtRef = useRef(0);
  const downRef = useRef<{ x: number; y: number; button: number } | null>(null);
  const dataRef = useRef(topology);
  dataRef.current = topology;
  /** Идёт операция трансформации (G/S/R или перетаскивание ручки) */
  const transforming = useTransformStore((state) => state.isActive);

  /**
   * Разрешает элемент под курсором: вершина → ребро → грань.
   * Вершины и рёбра проверяются в экранных координатах (пороги в px),
   * грань — raycast'ом по мешу.
   */
  const resolveTarget = useCallback(
    (clientX: number, clientY: number): HoverTarget | null => {
      const topo = dataRef.current;
      if (!topo) return null;
      const rect = gl.domElement.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const projector = makeProjector(camera, rect.width, rect.height);
      const coords: ScreenCoords = { x: 0, y: 0, z: 0 };
      const lp = topo.logicalPositions;

      // 1. Вершины — максимальный приоритет
      let bestVertex = -1;
      let bestVertexDist = VERTEX_PICK_THRESHOLD_PX;
      for (let v = 0; v < topo.weld.logicalCount; v++) {
        projector(lp[v * 3], lp[v * 3 + 1], lp[v * 3 + 2], coords);
        if (isBehindCamera(coords)) continue;
        const dist = Math.hypot(coords.x - px, coords.y - py);
        if (dist < bestVertexDist) {
          bestVertexDist = dist;
          bestVertex = v;
        }
      }
      if (bestVertex >= 0) return { type: 'vertex', vertexIndex: bestVertex };

      // 2. Рёбра — расстояние до отрезка в экранных координатах
      let bestEdge: string | null = null;
      let bestEdgeDist = EDGE_PICK_THRESHOLD_PX;
      for (const edge of topo.table.edges.values()) {
        const a = edge.a * 3;
        const b = edge.b * 3;
        projector(lp[a], lp[a + 1], lp[a + 2], coords);
        if (isBehindCamera(coords)) continue;
        const ax = coords.x;
        const ay = coords.y;
        projector(lp[b], lp[b + 1], lp[b + 2], coords);
        if (isBehindCamera(coords)) continue;
        const dist = distanceToSegmentPx(px, py, ax, ay, coords.x, coords.y);
        if (dist < bestEdgeDist) {
          bestEdgeDist = dist;
          bestEdge = edge.key;
        }
      }
      if (bestEdge) return { type: 'edge', edgeKey: bestEdge };

      // 3. Грань — raycast по мешу
      const mesh = meshRef.current;
      if (!mesh) return null;
      const ndc = new THREE.Vector2((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1);
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(mesh, false);
      const hit = hits.find((h) => h.faceIndex !== undefined);
      if (hit && hit.faceIndex !== undefined) {
        // Ребро квада, ближайшее к курсору, — направление кольца при Alt+клик
        const startEdgeKey = nearestQuadEdgeToCursor(
          topo.table,
          hit.faceIndex,
          projector,
          topo.logicalPositions,
          px,
          py,
        );
        return { type: 'face', faceIndex: hit.faceIndex, startEdgeKey };
      }
      return null;
    },
    [camera, gl, meshRef],
  );

  const handlePick = useCallback(
    (event: PointerEvent) => {
      // Во время трансформации клики не меняют выделение (подтверждение G/S/R)
      if (transformStore.getState().isActive) return;
      const topo = dataRef.current;
      if (!topo) return;
      const target = resolveTarget(event.clientX, event.clientY);
      const state = store.getState();
      const modifier = event.shiftKey ? 'toggle' : 'set';
      let next = null;
      if (event.altKey && target?.type === 'edge') {
        next = applyEdgeLoopPick(state.selection, target.edgeKey, topo.table, modifier);
      } else if (event.altKey && target?.type === 'face') {
        next = applyFaceRingPick(
          state.selection,
          target.faceIndex,
          topo.table,
          modifier,
          target.startEdgeKey,
        );
      } else if (target) {
        next = applyPick(state.selection, target, modifier, topo.table.quadMate, topo.table);
      } else if (!event.shiftKey) {
        next = clearSelection(state.selection);
      }
      if (next) store.setState({ selection: next });
    },
    [resolveTarget, store],
  );

  useEffect(() => {
    const dom = gl.domElement;
    const onMove = (event: PointerEvent) => {
      // Hover-пикинг выключен, пока идёт операция трансформации
      if (transformStore.getState().isActive) return;
      const now = performance.now();
      if (now - lastMoveAtRef.current < HOVER_THROTTLE_MS) return;
      lastMoveAtRef.current = now;
      setHover(resolveTarget(event.clientX, event.clientY));
    };
    const onLeave = () => setHover(null);
    const onDown = (event: PointerEvent) => {
      downRef.current = { x: event.clientX, y: event.clientY, button: event.button };
    };
    const onUp = (event: PointerEvent) => {
      const down = downRef.current;
      downRef.current = null;
      if (!down || down.button !== 0) return;
      // Драг камеры (орбита) не считается кликом
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_MAX_DELTA_PX) return;
      handlePick(event);
    };
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerleave', onLeave);
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    return () => {
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerleave', onLeave);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, [gl, resolveTarget, handlePick, store, transformStore]);

  // Во время операции подсветка элементов отключается целиком
  return { hover: transforming ? null : hover };
}