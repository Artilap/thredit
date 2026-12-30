/**
 * Общие утилиты топологических операций (этап 4): нормали граней,
 * знаковые расстояния до плоскости, проверки вырожденности.
 * Чистые функции без внешних зависимостей.
 */

/** Тройка координат (имя скоупится внутри topology; из barrel экспортируется как TopologyVec3) */
export type Vec3 = [number, number, number];

/** Дефолтный эпсилон классификации/вырожденности топологических операций */
export const DEFAULT_TOPOLOGY_EPSILON = 1e-6;

/**
 * Нормализованная нормаль треугольной грани по неиндексированному positions.
 * Для вырожденной грани (нулевая площадь) возвращает [0, 0, 0].
 */
export function computeFaceNormal(positions: Float32Array, faceIndex: number): Vec3 {
  const o = faceIndex * 3;
  const ax = positions[o * 3];
  const ay = positions[o * 3 + 1];
  const az = positions[o * 3 + 2];
  const bx = positions[(o + 1) * 3] - ax;
  const by = positions[(o + 1) * 3 + 1] - ay;
  const bz = positions[(o + 1) * 3 + 2] - az;
  const cx = positions[(o + 2) * 3] - ax;
  const cy = positions[(o + 2) * 3 + 1] - ay;
  const cz = positions[(o + 2) * 3 + 2] - az;
  const nx = by * cz - bz * cy;
  const ny = bz * cx - bx * cz;
  const nz = bx * cy - by * cx;
  const length = Math.hypot(nx, ny, nz);
  if (length === 0) return [0, 0, 0];
  return [nx / length, ny / length, nz / length];
}

/**
 * Знаковое расстояние от точки до плоскости: dot(point - planePoint, normal).
 * Плоскость считается нормализованной (см. normalizePlane в cut.ts).
 */
export function signedDistance(
  point: Vec3,
  planePoint: Vec3,
  planeNormal: Vec3,
): number {
  return (
    (point[0] - planePoint[0]) * planeNormal[0] +
    (point[1] - planePoint[1]) * planeNormal[1] +
    (point[2] - planePoint[2]) * planeNormal[2]
  );
}

/** Площадь треугольника по трём вершинам (половина длины векторного произведения) */
export function triangleArea(a: Vec3, b: Vec3, c: Vec3): number {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  return 0.5 * Math.hypot(nx, ny, nz);
}

/** Вырожден ли треугольник (площадь меньше epsilon) */
export function isDegenerateTriangle(
  a: Vec3,
  b: Vec3,
  c: Vec3,
  epsilon: number = DEFAULT_TOPOLOGY_EPSILON,
): boolean {
  return triangleArea(a, b, c) < epsilon;
}

/** Нормализует вектор; нулевой вектор остаётся нулевым */
export function normalizeVec3(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  if (length === 0) return [0, 0, 0];
  return [v[0] / length, v[1] / length, v[2] / length];
}