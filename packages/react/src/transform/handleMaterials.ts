import * as THREE from 'three';

/** Цвет подсветки ручки при наведении/перетаскивании */
export const GIZMO_HOVER_COLOR = '#ffaa00';

/** Материал подсвеченной ручки (наведение/перетаскивание) */
export const GIZMO_HOVER_MATERIAL = new THREE.MeshBasicMaterial({
  color: GIZMO_HOVER_COLOR,
  depthTest: false,
  transparent: true,
});

/** Полупрозрачный материал подсветки (плоскостные ручки) */
export const GIZMO_HOVER_SOFT_MATERIAL = new THREE.MeshBasicMaterial({
  color: GIZMO_HOVER_COLOR,
  depthTest: false,
  transparent: true,
  opacity: 0.7,
  side: THREE.DoubleSide,
});

/** Материал ручки с учётом подсветки */
export function handleMaterial(
  base: THREE.Material,
  hover: THREE.Material,
  highlighted: boolean,
): THREE.Material {
  return highlighted ? hover : base;
}
