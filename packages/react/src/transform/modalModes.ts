import * as THREE from 'three';
import type { TransformOp } from './transformSession';
import type { TransformOperation } from './transformStore';
import {
  axisDir,
  axisIndex,
  axisMode,
  planeMode,
  planeNormal,
  rotateMode,
  scaleAxisMode,
  scaleUniformMode,
  screenPlaneMode,
  type DragMode,
  type LocalAxes,
} from './dragModes';

/** Базис по умолчанию (мировые оси) для scaleBasis-операций */
export const IDENTITY_BASIS = {
  x: [1, 0, 0] as [number, number, number],
  y: [0, 1, 0] as [number, number, number],
  z: [0, 0, 1] as [number, number, number],
};

/** Shift+X ограничивает перемещение плоскостью YZ и т.п. */
export const SHIFT_PLANES: Record<string, 'yz' | 'xz' | 'xy'> = { x: 'yz', y: 'xz', z: 'xy' };

/** Старт модальной операции из текущего положения указателя */
export function startMode(
  op: TransformOperation,
  origin: THREE.Vector3,
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  localAxes: LocalAxes,
): DragMode | null {
  switch (op) {
    case 'translate':
      return screenPlaneMode(camera, origin, raycaster);
    case 'scale':
      return scaleUniformMode(camera, origin, raycaster);
    case 'rotate': {
      const normal = new THREE.Vector3();
      camera.getWorldDirection(normal);
      return rotateMode(origin, normal.normalize(), raycaster);
    }
  }
}

/** Переключение ограничения по оси (X/Y/Z) для активной операции */
export function axisConstraintMode(
  op: TransformOperation,
  letter: string,
  origin: THREE.Vector3,
  raycaster: THREE.Raycaster,
  localAxes: LocalAxes,
): DragMode | null {
  const axis = letter as 'x' | 'y' | 'z';
  const dir = axisDir(axis, localAxes);
  switch (op) {
    case 'translate':
      return axisMode(origin, dir, raycaster);
    case 'scale':
      return scaleAxisMode(origin, dir, axisIndex(axis), raycaster, localAxes ?? undefined);
    case 'rotate':
      return rotateMode(origin, dir, raycaster);
  }
}

/** Переключение ограничения по плоскости (Shift+X/Y/Z, только перемещение) */
export function planeConstraintMode(
  plane: 'yz' | 'xz' | 'xy',
  origin: THREE.Vector3,
  raycaster: THREE.Raycaster,
  localAxes: LocalAxes,
): DragMode | null {
  return planeMode(origin, planeNormal(plane, localAxes), raycaster);
}

/** Валидация накопления числовой строки: '-' только в начале, '.' один раз */
export function canAppendNumeric(current: string, char: string): boolean {
  if (char === '-') return current.length === 0;
  if (char === '.') return !current.includes('.');
  return /^[0-9]$/.test(char);
}

/**
 * Точная операция из числового ввода:
 *  - перемещение — по оси ограничения (без ограничения — X, упрощение);
 *  - масштаб — множитель (равномерный или по оси ограничения);
 *  - поворот — угол в градусах вокруг оси ограничения
 *    (без ограничения — вокруг оси взгляда viewDir).
 */
export function numericTransformOp(
  op: TransformOperation,
  value: number,
  axisConstraint: string | null,
  localAxes: LocalAxes,
  viewDir: THREE.Vector3,
): TransformOp {
  switch (op) {
    case 'translate': {
      const axis = (axisConstraint ?? 'x') as 'x' | 'y' | 'z';
      const dir = axisDir(axis, localAxes);
      return { type: 'translate', delta: [dir.x * value, dir.y * value, dir.z * value] };
    }
    case 'scale': {
      if (!axisConstraint) return { type: 'scale', scale: [value, value, value] };
      const scale: [number, number, number] = [1, 1, 1];
      scale[axisIndex(axisConstraint as 'x' | 'y' | 'z')] = value;
      return { type: 'scaleBasis', basis: localAxes ?? IDENTITY_BASIS, scale };
    }
    case 'rotate': {
      const angle = (value * Math.PI) / 180;
      if (axisConstraint) {
        const dir = axisDir(axisConstraint as 'x' | 'y' | 'z', localAxes);
        return { type: 'rotate', axis: dir.toArray(), angle };
      }
      return { type: 'rotate', axis: viewDir.toArray(), angle };
    }
  }
}
