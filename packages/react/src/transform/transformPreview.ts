import * as THREE from 'three';

/**
 * Запись превью-позиций в position-атрибут меша без пересоздания геометрии
 * (правило производительности: attribute.needsUpdate = true).
 *
 * Атрибут геометрии ссылается на массив positions меша из editorStore,
 * поэтому во время операции массив мутируется — при отмене его нужно
 * восстановить из initialPositions (снимок начала операции).
 */
export function applyTransformPreview(
  meshRef: React.MutableRefObject<THREE.Mesh | null>,
  positions: Float32Array,
): void {
  const geometry = meshRef.current?.geometry;
  if (!geometry) return;
  const attribute = geometry.getAttribute('position');
  if (!(attribute instanceof THREE.BufferAttribute)) return;
  const array = attribute.array as Float32Array;
  if (array.length !== positions.length) {
    throw new Error('[thredit] preview positions length mismatch with geometry');
  }
  array.set(positions);
  attribute.needsUpdate = true;
  if (geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
}

/** Восстановление геометрии из снимка начала операции (отмена) */
export function revertTransformPreview(
  meshRef: React.MutableRefObject<THREE.Mesh | null>,
  initialPositions: Float32Array,
): void {
  applyTransformPreview(meshRef, initialPositions);
}
