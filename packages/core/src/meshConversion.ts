import * as THREE from 'three';
import type { EditableMesh } from './mesh';

let meshIdCounter = 0;

function nextMeshId(): string {
  meshIdCounter += 1;
  return `mesh-${meshIdCounter}`;
}

/**
 * Конвертирует произвольную (в том числе индексированную) BufferGeometry
 * в EditableMesh — неиндексированный формат, пригодный для операций по граням.
 */
export function editableMeshFromGeometry(
  geometry: THREE.BufferGeometry,
  id: string = nextMeshId(),
): EditableMesh {
  const nonIndexed = geometry.index !== null ? geometry.toNonIndexed() : geometry;
  const positionAttr = nonIndexed.getAttribute('position');
  if (!positionAttr) {
    throw new Error('[thredit] geometry has no "position" attribute');
  }

  const colorAttr = nonIndexed.getAttribute('color');
  const uvAttr = nonIndexed.getAttribute('uv');

  return {
    id,
    positions: new Float32Array(positionAttr.array as ArrayLike<number>),
    colors: colorAttr ? new Float32Array(colorAttr.array as ArrayLike<number>) : null,
    uvs: uvAttr ? new Float32Array(uvAttr.array as ArrayLike<number>) : null,
    faceMaterials: new Map(),
  };
}
