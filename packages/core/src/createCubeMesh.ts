import * as THREE from 'three';
import { editableMeshFromGeometry } from './meshConversion';
import type { EditableMesh } from './mesh';

/**
 * Создаёт EditableMesh из куба со стороной `size` (по умолчанию 1×1×1),
 * центрированного в начале координат. Встроенная BoxGeometry нельзя
 * редактировать напрямую — поэтому сразу конвертируется в неиндексированный
 * формат: 12 треугольных граней, 36 вершин.
 */
export function createCubeMesh(size = 1): EditableMesh {
  const geometry = new THREE.BoxGeometry(size, size, size);
  const mesh = editableMeshFromGeometry(geometry);
  geometry.dispose();
  return mesh;
}
