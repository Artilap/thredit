import * as THREE from 'three';
import { editableMeshFromGeometry } from './meshConversion';
import type { EditableMesh } from './mesh';

/** Пресеты примитивов, поддерживаемые редактором */
export type PrimitiveType = 'box' | 'sphere' | 'cone' | 'cylinder';

function meshFromGeometry(geometry: THREE.BufferGeometry): EditableMesh {
  const mesh = editableMeshFromGeometry(geometry);
  geometry.dispose();
  return mesh;
}

/**
 * Создаёт EditableMesh из сферы радиуса `radius` (по умолчанию 0.5),
 * центрированной в начале координат. Встроенная SphereGeometry нельзя
 * редактировать напрямую — сразу конвертируется в неиндексированный формат.
 * По умолчанию 16×12 сегментов (352 треугольные грани).
 */
export function createSphereMesh(
  radius = 0.5,
  widthSegments = 16,
  heightSegments = 12,
): EditableMesh {
  return meshFromGeometry(new THREE.SphereGeometry(radius, widthSegments, heightSegments));
}

/**
 * Создаёт EditableMesh из конуса радиусом `radius` и высотой `height`
 * (по умолчанию 0.5 и 1), основание в плоскости Y = -height/2.
 * По умолчанию 16 радиальных сегментов (48 треугольных граней:
 * 2 на боковой сегмент + веер основания).
 */
export function createConeMesh(radius = 0.5, height = 1, radialSegments = 16): EditableMesh {
  return meshFromGeometry(new THREE.ConeGeometry(radius, height, radialSegments));
}

/**
 * Создаёт EditableMesh из цилиндра радиусом `radius` и высотой `height`
 * (по умолчанию 0.5 и 1), центрированного в начале координат.
 * По умолчанию 16 радиальных сегментов (64 треугольные грани).
 */
export function createCylinderMesh(
  radius = 0.5,
  height = 1,
  radialSegments = 16,
): EditableMesh {
  return meshFromGeometry(new THREE.CylinderGeometry(radius, radius, height, radialSegments));
}
