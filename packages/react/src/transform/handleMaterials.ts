import * as THREE from 'three';

/**
 * Материал подсвеченной ручки: копия базового материала с более насыщенным
 * цветом того же оттенка — насыщенность +0.4 (до максимума) и lightness −0.2,
 * чтобы цвет стал глубже и ярче воспринимался, но не уходил в белый.
 * Кэшируется по базовому материалу — создаётся один раз, не на кадр/рендер.
 */
const HOVER_CACHE = new Map<THREE.MeshBasicMaterial, THREE.MeshBasicMaterial>();

/** Материал ручки с учётом подсветки (наведение/перетаскивание) */
export function handleMaterial(
  base: THREE.MeshBasicMaterial,
  highlighted: boolean,
): THREE.MeshBasicMaterial {
  if (!highlighted) return base;
  let hover = HOVER_CACHE.get(base);
  if (!hover) {
    hover = base.clone();
    const hsl = { h: 0, s: 0, l: 0 };
    base.color.getHSL(hsl);
    hover.color.setHSL(
      hsl.h,
      Math.min(1, hsl.s + 0.4),
      Math.max(0.05, hsl.l - 0.2),
    );
    HOVER_CACHE.set(base, hover);
  }
  return hover;
}
