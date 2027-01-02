import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { EdgeTable } from '@thredit/core';
import { useEditorStore } from '../MeshEditorProvider';
import { EDGE_BASE_COLOR, HOVER_COLOR, SELECTED_COLOR } from './colors';
import type { HoverTarget } from '../hooks/usePicking';

interface WireframeOverlayProps {
  table: EdgeTable;
  logicalPositions: Float32Array;
  hover: HoverTarget | null;
  /** Рентген: true — каркас виден насквозь, false — скрыт лицевыми гранями */
  xray: boolean;
}

/**
 * Каркас сетки: LineSegments по уникальным рёбрам. Без рентгена каркас
 * проверяется по глубине (задние рёбра скрыты поверхностью, как в Blender),
 * с рентгеном виден насквозь (depthTest: false). Без пересборки
 * геометрии — обновляется только color-атрибут.
 */
export function WireframeOverlay({ table, logicalPositions, hover, xray }: WireframeOverlayProps) {
  const selection = useEditorStore((s) => s.selection);

  const { geometry, edgeKeys } = useMemo(() => {
    const count = table.edges.size;
    const positions = new Float32Array(count * 2 * 3);
    const colors = new Float32Array(count * 2 * 3);
    const keys: string[] = [];
    let i = 0;
    for (const edge of table.edges.values()) {
      keys.push(edge.key);
      for (const logical of [edge.a, edge.b]) {
        positions[i++] = logicalPositions[logical * 3];
        positions[i++] = logicalPositions[logical * 3 + 1];
        positions[i++] = logicalPositions[logical * 3 + 2];
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { geometry, edgeKeys: keys };
  }, [table, logicalPositions]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    const attr = geometry.getAttribute('color') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    edgeKeys.forEach((key, i) => {
      const color =
        selection.selectedEdges.has(key)
          ? SELECTED_COLOR
          : hover?.type === 'edge' && hover.edgeKey === key
            ? HOVER_COLOR
            : EDGE_BASE_COLOR;
      arr[i * 6] = color.r;
      arr[i * 6 + 1] = color.g;
      arr[i * 6 + 2] = color.b;
      arr[i * 6 + 3] = color.r;
      arr[i * 6 + 4] = color.g;
      arr[i * 6 + 5] = color.b;
    });
    attr.needsUpdate = true;
  }, [geometry, edgeKeys, selection, hover]);

  return (
    <lineSegments geometry={geometry} renderOrder={1}>
      <lineBasicMaterial vertexColors depthTest={!xray} transparent opacity={1} />
    </lineSegments>
  );
}