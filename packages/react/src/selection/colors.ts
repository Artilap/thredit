import * as THREE from 'three';

/**
 * Цвета подсветки элементов (этап 2: единый hover-пикинг без режимов).
 * THREE.Color при ColorManagement по умолчанию конвертирует hex
 * в линейное пространство — значения готовы для color-атрибута.
 */
export const FACE_BASE_COLOR = new THREE.Color('#c8ccd4');
export const HOVER_COLOR = new THREE.Color('#ffc857');
/** Оранжевый выделения, как в Blender */
export const SELECTED_COLOR = new THREE.Color('#ff8800');
export const EDGE_BASE_COLOR = new THREE.Color('#20202a');
export const VERTEX_BASE_COLOR = new THREE.Color('#15151c');