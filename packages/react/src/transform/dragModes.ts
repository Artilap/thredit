import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { GizmoBasis, TransformOp } from './transformSession';

export type GizmoAxis = 'x' | 'y' | 'z';
export type GizmoPlane = 'xy' | 'yz' | 'xz';

/** Цель захвата ручки gizmo (все операции: translate / scale / rotate) */
export type GrabTarget =
  | { kind: 'axis'; axis: GizmoAxis }
  | { kind: 'plane'; plane: GizmoPlane }
  | { kind: 'screen' }
  | { kind: 'scaleAxis'; axis: GizmoAxis }
  | { kind: 'scaleUniform' }
  | { kind: 'rotateAxis'; axis: GizmoAxis }
  | { kind: 'rotateView' };

export type GizmoGrabHandler = (target: GrabTarget, event: ThreeEvent<PointerEvent>) => void;

/** Локальные оси gizmo (orientation === 'local') или null (глобальные) */
export type LocalAxes = {
  x: [number, number, number];
  y: [number, number, number];
  z: [number, number, number];
} | null;

/** Единичные мировые оси (глобальная ориентация) */
export const AXIS_VECTORS: Record<GizmoAxis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

/** Нормали плоскостных ручек (глобальная ориентация) */
export const PLANE_NORMALS: Record<GizmoPlane, THREE.Vector3> = {
  xy: new THREE.Vector3(0, 0, 1),
  yz: new THREE.Vector3(1, 0, 0),
  xz: new THREE.Vector3(0, 1, 0),
};

/** Ось, нормаль которой задаёт плоскость (для Shift+X → 'yz' и т.п.) */
export function planeAxis(plane: GizmoPlane): GizmoAxis {
  return plane === 'xy' ? 'z' : plane === 'xz' ? 'y' : 'x';
}

/** Направление оси gizmo в мире (локальные оси или глобальные) */
export function axisDir(axis: GizmoAxis, localAxes: LocalAxes): THREE.Vector3 {
  const dir = new THREE.Vector3(...(localAxes?.[axis] ?? [0, 0, 0]));
  if (dir.lengthSq() < 1e-9) dir.copy(AXIS_VECTORS[axis]);
  return dir.normalize();
}

/** Нормаль плоскостной ручки в мире (локальные оси или глобальные) */
export function planeNormal(plane: GizmoPlane, localAxes: LocalAxes): THREE.Vector3 {
  return axisDir(planeAxis(plane), localAxes);
}

/** Луч камеры через точку экрана (клиентские координаты) */
export function pointerRaycaster(
  camera: THREE.Camera,
  domElement: HTMLElement,
  clientX: number,
  clientY: number,
): THREE.Raycaster {
  const rect = domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  return raycaster;
}

/** Параметр ближайшей точки прямой origin+s·dir к лучу (единичные dir) */
export function closestParamOnAxis(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  ray: THREE.Ray,
): number {
  const w0 = new THREE.Vector3().subVectors(origin, ray.origin);
  const b = dir.dot(ray.direction);
  const denom = 1 - b * b;
  if (Math.abs(denom) < 1e-8) return 0; // ось параллельна лучу — дельта не определена
  const d = dir.dot(w0);
  const e = ray.direction.dot(w0);
  return (b * e - d) / denom;
}

/** Минимальное опорное расстояние для относительных режимов (scale) */
const MIN_REF = 1e-3;

/** Подписанный угол точки пересечения луча с плоскостью вокруг её нормали */
export function planeAngle(
  origin: THREE.Vector3,
  normal: THREE.Vector3,
  raycaster: THREE.Raycaster,
): number | null {
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, point)) return null;
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  // Базис (u, v) с u × v = normal — правая тройка
  u.set(1, 0, 0);
  if (Math.abs(u.dot(normal)) > 0.9) u.set(0, 1, 0);
  v.crossVectors(normal, u).normalize();
  u.crossVectors(v, normal).normalize();
  const w = new THREE.Vector3().subVectors(point, origin);
  return Math.atan2(w.dot(v), w.dot(u));
}

/** Способ ограничения трансформации (перетаскивание ручки / модальный режим) */
export type DragMode =
  | { kind: 'axis'; origin: THREE.Vector3; dir: THREE.Vector3; t0: number }
  | { kind: 'plane'; normal: THREE.Vector3; p0: THREE.Vector3 }
  | { kind: 'scaleAxis'; origin: THREE.Vector3; dir: THREE.Vector3; s0: number; index: 0 | 1 | 2; basis: GizmoBasis }
  | { kind: 'scaleUniform'; origin: THREE.Vector3; normal: THREE.Vector3; d0: number }
  | { kind: 'rotate'; origin: THREE.Vector3; normal: THREE.Vector3; a0: number };

/** Режим перемещения вдоль оси */
export function axisMode(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  raycaster: THREE.Raycaster,
): DragMode {
  return { kind: 'axis', origin, dir, t0: closestParamOnAxis(origin, dir, raycaster.ray) };
}

/** Режим перемещения в плоскости (null — луч параллелен плоскости) */
export function planeMode(
  origin: THREE.Vector3,
  normal: THREE.Vector3,
  raycaster: THREE.Raycaster,
): DragMode | null {
  const p0 = new THREE.Vector3();
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
  if (!raycaster.ray.intersectPlane(plane, p0)) return null;
  return { kind: 'plane', normal, p0 };
}

/** Свободное перемещение в плоскости экрана (null — луч мимо плоскости) */
export function screenPlaneMode(
  camera: THREE.Camera,
  origin: THREE.Vector3,
  raycaster: THREE.Raycaster,
): DragMode | null {
  const normal = new THREE.Vector3();
  camera.getWorldDirection(normal);
  return planeMode(origin, normal.normalize(), raycaster);
}

/** Режим масштаба вдоль оси (s0 — опорное расстояние от pivot до захвата) */
export function scaleAxisMode(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  index: 0 | 1 | 2,
  raycaster: THREE.Raycaster,
  basis: GizmoBasis = IDENTITY_BASIS,
): DragMode {
  const s0 = Math.abs(closestParamOnAxis(origin, dir, raycaster.ray));
  return { kind: 'scaleAxis', origin, dir, s0: Math.max(s0, MIN_REF), index, basis };
}

/** Равномерный масштаб (d0 — опорное расстояние в плоскости экрана) */
export function scaleUniformMode(
  camera: THREE.Camera,
  origin: THREE.Vector3,
  raycaster: THREE.Raycaster,
): DragMode | null {
  const normal = new THREE.Vector3();
  camera.getWorldDirection(normal);
  normal.normalize();
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, point)) return null;
  return { kind: 'scaleUniform', origin, normal, d0: Math.max(point.distanceTo(origin), MIN_REF) };
}

/** Режим вращения вокруг оси (a0 — стартовый угол в плоскости кольца) */
export function rotateMode(
  origin: THREE.Vector3,
  normal: THREE.Vector3,
  raycaster: THREE.Raycaster,
): DragMode | null {
  const a0 = planeAngle(origin, normal, raycaster);
  if (a0 === null) return null;
  return { kind: 'rotate', origin, normal: normal.clone().normalize(), a0 };
}

const AXIS_INDEX: Record<GizmoAxis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

/** Базис по умолчанию (мировые оси) для scaleBasis-операций */
export const IDENTITY_BASIS = {
  x: [1, 0, 0] as [number, number, number],
  y: [0, 1, 0] as [number, number, number],
  z: [0, 0, 1] as [number, number, number],
};

/**
 * Операция трансформации для текущего положения указателя.
 * slow — режим точного движения (Shift): гашение величины ×0.1.
 */
export function dragModeOp(
  mode: DragMode,
  raycaster: THREE.Raycaster,
  slow = false,
): TransformOp | null {
  const k = slow ? 0.1 : 1;
  switch (mode.kind) {
    case 'axis': {
      const s = closestParamOnAxis(mode.origin, mode.dir, raycaster.ray);
      const d = (s - mode.t0) * k;
      return { type: 'translate', delta: [mode.dir.x * d, mode.dir.y * d, mode.dir.z * d] };
    }
    case 'plane': {
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(mode.normal, mode.p0);
      const point = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, point)) return null;
      return {
        type: 'translate',
        delta: [(point.x - mode.p0.x) * k, (point.y - mode.p0.y) * k, (point.z - mode.p0.z) * k],
      };
    }
    case 'scaleAxis': {
      const s = Math.abs(closestParamOnAxis(mode.origin, mode.dir, raycaster.ray));
      const factor = 1 + (s / mode.s0 - 1) * k;
      const scale: [number, number, number] = [1, 1, 1];
      scale[mode.index] = factor;
      return { type: 'scaleBasis', basis: mode.basis, scale };
    }
    case 'scaleUniform': {
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(mode.normal, mode.origin);
      const point = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, point)) return null;
      const factor = 1 + (point.distanceTo(mode.origin) / mode.d0 - 1) * k;
      return { type: 'scale', scale: [factor, factor, factor] };
    }
    case 'rotate': {
      const a = planeAngle(mode.origin, mode.normal, raycaster);
      if (a === null) return null;
      let angle = a - mode.a0;
      // Кратчайший путь через ±π (переход через границу atan2)
      if (angle > Math.PI) angle -= 2 * Math.PI;
      if (angle < -Math.PI) angle += 2 * Math.PI;
      return { type: 'rotate', axis: mode.normal.toArray(), angle: angle * k };
    }
  }
}

/** Индекс оси базиса для scale-операции по имени оси */
export function axisIndex(axis: GizmoAxis): 0 | 1 | 2 {
  return AXIS_INDEX[axis];
}

/**
 * Идентификатор ручки для подсветки (hoveredHandle/draggedHandle).
 * Формат должен совпадать с id в TranslateHandles/ScaleHandles/RotateHandles.
 */
export function grabTargetId(target: GrabTarget): string {
  switch (target.kind) {
    case 'axis':
      return `translate:${target.axis}`;
    case 'plane':
      return `translate:${target.plane}`;
    case 'screen':
      return 'translate:center';
    case 'scaleAxis':
      return `scale:${target.axis}`;
    case 'scaleUniform':
      return 'scale:center';
    case 'rotateAxis':
      return `rotate:${target.axis}`;
    case 'rotateView':
      return 'rotate:view';
  }
}
