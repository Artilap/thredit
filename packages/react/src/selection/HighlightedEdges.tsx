import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import type * as THREE from 'three';
import type { EdgeTable } from '@thredit/core';
import { useEditorStore } from '../MeshEditorProvider';
import { HOVER_COLOR, SELECTED_COLOR } from './colors';
import type { HoverTarget } from '../hooks/usePicking';

interface HighlightedEdgesProps {
  table: EdgeTable;
  logicalPositions: Float32Array;
  hover: HoverTarget | null;
  /** Рентген: true — подсветка видна насквозь, false — скрыта гранями */
  xray: boolean;
}

/** Толщина fat-line поверх 1px каркаса, в пикселях экрана */
const HIGHLIGHT_LINE_WIDTH_PX = 3;

type Point3 = [number, number, number];

/**
 * Толстые линии (fat lines, Line2/LineMaterial через drei Line) для
 * выделенных и наведённых рёбер и контуров выделенных граней.
 * LineBasicMaterial в WebGL всегда рисует 1px — поэтому подсветка
 * рисуется отдельным overlay'ем поверх каркаса (renderOrder 2).
 * Без рентгена подсветка проверяется по глубине (задние рёбра скрыты
 * лицевыми гранями), с рентгеном — видна насквозь.
 * Геометрия пересобирается только при изменении набора подсвеченных
 * рёбер — он мал по размеру.
 */
export function HighlightedEdges({ table, logicalPositions, hover, xray }: HighlightedEdgesProps) {
  const selection = useEditorStore((s) => s.selection);

  const { points, colors } = useMemo(() => {
    // edgeKey → цвет; приоритет: выделение, затем hover
    const colored = new Map<string, THREE.Color>();
    for (const key of selection.selectedEdges) colored.set(key, SELECTED_COLOR);
    for (const face of selection.selectedFaces) {
      for (const key of table.faceEdges[face]) colored.set(key, SELECTED_COLOR);
    }
    if (hover?.type === 'edge') {
      colored.set(hover.edgeKey, HOVER_COLOR);
    } else if (hover?.type === 'face') {
      for (const key of table.faceEdges[hover.faceIndex]) colored.set(key, HOVER_COLOR);
    }

    const pts: Point3[] = [];
    const cols: [number, number, number][] = [];
    for (const [key, color] of colored) {
      const edge = table.edges.get(key);
      if (!edge) continue;
      const a = edge.a * 3;
      const b = edge.b * 3;
      pts.push(
        [logicalPositions[a], logicalPositions[a + 1], logicalPositions[a + 2]],
        [logicalPositions[b], logicalPositions[b + 1], logicalPositions[b + 2]],
      );
      cols.push([color.r, color.g, color.b], [color.r, color.g, color.b]);
    }
    return { points: pts, colors: cols };
  }, [table, logicalPositions, selection, hover]);

  if (points.length === 0) return null;
  return (
    <Line
      points={points}
      vertexColors={colors}
      lineWidth={HIGHLIGHT_LINE_WIDTH_PX}
      segments
      depthTest={!xray}
      transparent
      renderOrder={2}
    />
  );
}