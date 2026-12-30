import { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import { capFaces, type EdgeTable } from '@thredit/core';
import { useEditorStore } from '../MeshEditorProvider';
import { FACE_BASE_COLOR, HOVER_COLOR, SELECTED_COLOR } from './colors';
import type { HoverTarget } from '../hooks/usePicking';

interface FaceHighlightProps {
  geometry: THREE.BufferGeometry;
  faceCount: number;
  /** Карта квадов из EdgeTable: грань подсвечивается целиком квадом */
  quadMate: Int32Array;
  /** Таблица рёбер: треугольник торца подсвечивается целиком веером */
  table: EdgeTable;
  hover: HoverTarget | null;
}

/**
 * Подсветка граней через color-атрибут геометрии меша
 * (vertexColors у материала). Геометрия не пересоздаётся —
 * только запись в атрибут + needsUpdate. Подсветка повторяет
 * то, что выделится по клику: грань — целиком квадом
 * (quadMate), треугольник торца — целиком веером (capFaces).
 */
export function FaceHighlight({ geometry, faceCount, quadMate, table, hover }: FaceHighlightProps) {
  const selection = useEditorStore((s) => s.selection);

  const hoverFaces = useMemo(() => {
    if (hover?.type !== 'face') return null;
    const cap = capFaces(table, hover.faceIndex);
    return cap && cap.length > 1 ? cap : [hover.faceIndex];
  }, [table, hover]);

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
        hoverFaces !== null &&
        (hoverFaces.includes(face) ||
          (mate >= 0 && hoverFaces.includes(mate)));
      const color = selected ? SELECTED_COLOR : hovered ? HOVER_COLOR : FACE_BASE_COLOR;
      for (let vertex = 0; vertex < 3; vertex++) {
        const offset = face * 9 + vertex * 3;
        arr[offset] = color.r;
        arr[offset + 1] = color.g;
        arr[offset + 2] = color.b;
      }
    }
    attr.needsUpdate = true;
  }, [geometry, faceCount, quadMate, selection, hoverFaces]);

  return null;
}