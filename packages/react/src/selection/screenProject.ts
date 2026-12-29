import * as THREE from 'three';

/** Координаты точки в пиксельных координатах вьюпорта; z — NDC-глубина */
export interface ScreenCoords {
  x: number;
  y: number;
  z: number;
}

export type Projector = (x: number, y: number, z: number, out: ScreenCoords) => ScreenCoords;

/**
 * Фабрика проектора мировых координат в пиксели вьюпорта.
 * Создаётся на каждое событие пикинга (камера и размер актуальны).
 */
export function makeProjector(camera: THREE.Camera, width: number, height: number): Projector {
  const v = new THREE.Vector3();
  return (x, y, z, out) => {
    v.set(x, y, z).project(camera);
    out.x = (v.x * 0.5 + 0.5) * width;
    out.y = (-v.y * 0.5 + 0.5) * height;
    out.z = v.z;
    return out;
  };
}

/** Точка за дальней/перед ближней плоскостью — кандидат не рассматривается */
export function isBehindCamera(coords: ScreenCoords): boolean {
  return coords.z > 1 || coords.z < -1;
}

/** Расстояние от точки до отрезка в пикселях (экранных) */
export function distanceToSegmentPx(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 === 0 ? 0 : ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}