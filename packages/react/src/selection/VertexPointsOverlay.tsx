import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useEditorStore } from '../MeshEditorProvider';
import { HOVER_COLOR, SELECTED_COLOR, VERTEX_BASE_COLOR } from './colors';
import type { HoverTarget } from '../hooks/usePicking';

/** Размер точки вершины в пикселях (sizeAttenuation: false) */
export const VERTEX_POINT_SIZE_PX = 9;

interface VertexPointsOverlayProps {
  logicalPositions: Float32Array;
  logicalCount: number;
  hover: HoverTarget | null;
  /** Рентген: true — точки видны насквозь, false — скрыты гранями */
  xray: boolean;
}

/**
 * Точки вершин (THREE.Points). Без рентгена проверяются по глубине
 * (задние вершины скрыты поверхностью, как в Blender), с рентгеном
 * рисуются поверх сетки; обновление выделения — только color-атрибут,
 * без пересборки.
 */
export function VertexPointsOverlay({
  logicalPositions,
  logicalCount,
  hover,
  xray,
}: VertexPointsOverlayProps) {
  const selection = useEditorStore((s) => s.selection);

  const geometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(logicalPositions.slice(), 3),
    );
    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(logicalCount * 3), 3),
    );
    return geometry;
  }, [logicalPositions, logicalCount]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    const attr = geometry.getAttribute('color') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let v = 0; v < logicalCount; v++) {
      const color = selection.selectedVertices.has(v)
        ? SELECTED_COLOR
        : hover?.type === 'vertex' && hover.vertexIndex === v
          ? HOVER_COLOR
          : VERTEX_BASE_COLOR;
      arr[v * 3] = color.r;
      arr[v * 3 + 1] = color.g;
      arr[v * 3 + 2] = color.b;
    }
    attr.needsUpdate = true;
  }, [geometry, logicalCount, selection, hover]);

  return (
    <points geometry={geometry} renderOrder={2}>
      <pointsMaterial size={VERTEX_POINT_SIZE_PX} sizeAttenuation={false} vertexColors depthTest={!xray} />
    </points>
  );
}