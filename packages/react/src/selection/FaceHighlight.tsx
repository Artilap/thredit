import { useEffect } from 'react';
import type * as THREE from 'three';
import { useEditorStore } from '../MeshEditorProvider';
import { FACE_BASE_COLOR, HOVER_COLOR, SELECTED_COLOR } from './colors';
import type { HoverTarget } from '../hooks/usePicking';

interface FaceHighlightProps {
  geometry: THREE.BufferGeometry;
  faceCount: number;
  /** Карта квадов из EdgeTable: грань подсвечивается целиком квадом */
  quadMate: Int32Array;
  hover: HoverTarget | null;
}

/**
 * Подсветка граней через color-атрибут геометрии меша
 * (vertexColors у материала). Геометрия не пересоздаётся —
 * только запись в атрибут + needsUpdate. Грань подсвечивается
 * целиком квадом: вместе с копланарным близнецом (quadMate).
 */
export function FaceHighlight({ geometry, faceCount, quadMate, hover }: FaceHighlightProps) {
  const selection = useEditorStore((s) => s.selection);

  useEffect(() => {
    const attr = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!attr) return;
    const arr = attr.array as Float32Array;
    for (let face = 0; face < faceCount; face++) {
      const mate = quadMate[face];
      const selected =
        selection.selectedFaces.has(face) ||
        (mate >= 0 && selection.selectedFaces.has(mate));
      const hovered =
        hover?.type === 'face' &&
        (hover.faceIndex === face || (mate >= 0 && hover.faceIndex === mate));
      const color = selected ? SELECTED_COLOR : hovered ? HOVER_COLOR : FACE_BASE_COLOR;
      for (let vertex = 0; vertex < 3; vertex++) {
        const offset = face * 9 + vertex * 3;
        arr[offset] = color.r;
        arr[offset + 1] = color.g;
        arr[offset + 2] = color.b;
      }
    }
    attr.needsUpdate = true;
  }, [geometry, faceCount, quadMate, selection, hover]);

  return null;
}