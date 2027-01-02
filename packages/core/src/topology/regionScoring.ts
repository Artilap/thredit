/**
 * Скоринг и ориентация кандидатов ретриангуляции региона.
 *
 * Оценка качества триангуляции контура в 3D:
 *  - вырожденные треугольники (нулевая площадь) — «сливеры» вдоль контура;
 *  - перекрытия (сегмент используется больше двух треугольников);
 *  - хорды из forbiddenPairs (растворённые рёбра / существующие диагонали);
 *  - нормали внутрь относительно ближайшей исходной грани региона;
 *  - «глубина»: центроид треугольника погружён под плоскость ближайшей
 *    исходной грани глубже допустимого рельефа — ловит треугольники-
 *    «переправы» сквозь тело (сфера), чья нормаль по знаку выглядит «наружу».
 * Итог: дефекты × DEGENERATE_PENALTY + сумма квадратов площадей.
 */
import type { EditableMesh } from '../mesh';
import type { DissolveRegion } from './dissolve';
import { pairKey } from './earClip';
import { computeFaceNormal, DEFAULT_TOPOLOGY_EPSILON, triangleArea, type Vec3 } from './helpers';

/** Штраф триангуляции: вырожденный треугольник / перекрытие / запрет */
const DEGENERATE_PENALTY = 1000;

/** Порог параллельности треугольника локальной поверхности (cos 60°) */
export const COS_SURFACE_SIMILAR = 0.5;

/** Допустимая глубина центроида треугольника под поверхностью (×√area грани) */
const DEPTH_FACTOR = 2;

/** Нормаль треугольника по трём вершинам */
export function triangleNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: Vec3 = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const len = Math.hypot(n[0], n[1], n[2]);
  return len > 1e-12 ? [n[0] / len, n[1] / len, n[2] / len] : n;
}

/** Оценка качества: дефекты × DEGENERATE_PENALTY + сумма квадратов площадей */
export function scoreTriangulation(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
  triangles: ReadonlyArray<readonly [number, number, number]>,
  forbidden?: ReadonlySet<string>,
): number {
  let defects = 0;
  let areaScore = 0;
  const usage = new Map<string, number>();
  for (const [a, b, c] of triangles) {
    const area = triangleArea(corners[a], corners[b], corners[c]);
    if (area < DEFAULT_TOPOLOGY_EPSILON) defects++;
    areaScore += area * area;
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = pairKey(p, q);
      if (forbidden?.has(key)) defects++;
      const count = (usage.get(key) ?? 0) + 1;
      usage.set(key, count);
      if (count > 2) defects++;
    }
  }
  // Нормали треугольников против ближайшей исходной грани региона:
  //  - знак: нормаль смотрит внутрь (n·ref < 0) — дефект;
  //  - глубина: центроид под плоскостью ближайшей грани глубже рельефа —
  //    дефект. Проверки по знаку недостаточно: треугольник-«переправа»
  //    (вершина у полюса → ряд у противоположного полюса) проходит через
  //    тело сферы, его нормаль почти перпендикулярна нормали ближайшей
  //    грани и по знаку выглядит «наружу», а геометрически режет тело.
  for (const [a, b, c] of triangles) {
    const n = triangleNormal(corners[a], corners[b], corners[c]);
    const reference = outwardNormal(mesh, region, corners[a]);
    if (n[0] * reference[0] + n[1] * reference[1] + n[2] * reference[2] < 0) defects++;
    const centroid: Vec3 = [
      (corners[a][0] + corners[b][0] + corners[c][0]) / 3,
      (corners[a][1] + corners[b][1] + corners[c][1]) / 3,
      (corners[a][2] + corners[b][2] + corners[c][2]) / 3,
    ];
    const face = nearestRegionFace(mesh, region, centroid);
    const depth = pointPlaneDistance(
      centroid,
      faceCentroid(mesh, face),
      computeFaceNormal(mesh.positions, face),
    );
    const faceSize = Math.sqrt(faceArea(mesh.positions, face));
    if (depth > DEPTH_FACTOR * faceSize) defects++;
  }
  return defects * DEGENERATE_PENALTY + areaScore;
}

/**
 * «Наружная» нормаль в точке: нормаль исходной грани региона, чья
 * центроида ближе всего к точке.
 */
export function outwardNormal(mesh: EditableMesh, region: DissolveRegion, point: Vec3): Vec3 {
  return computeFaceNormal(mesh.positions, nearestRegionFace(mesh, region, point));
}

/** Исходная грань региона, чья центроида ближе всего к точке */
function nearestRegionFace(mesh: EditableMesh, region: DissolveRegion, point: Vec3): number {
  let best = region.faces[0];
  let bestDist = Infinity;
  for (const face of region.faces) {
    const c = faceCentroid(mesh, face);
    const dx = c[0] - point[0];
    const dy = c[1] - point[1];
    const dz = c[2] - point[2];
    const dist = dx * dx + dy * dy + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      best = face;
    }
  }
  return best;
}

/** Центроида грани (грани — треугольники) */
function faceCentroid(mesh: EditableMesh, face: number): Vec3 {
  const base = face * 9;
  return [
    (mesh.positions[base] + mesh.positions[base + 3] + mesh.positions[base + 6]) / 3,
    (mesh.positions[base + 1] + mesh.positions[base + 4] + mesh.positions[base + 7]) / 3,
    (mesh.positions[base + 2] + mesh.positions[base + 5] + mesh.positions[base + 8]) / 3,
  ];
}

/** Расстояние точки от плоскости (по нормали плоскости, по модулю знака) */
function pointPlaneDistance(point: Vec3, planePoint: Vec3, planeNormal: Vec3): number {
  const dx = point[0] - planePoint[0];
  const dy = point[1] - planePoint[1];
  const dz = point[2] - planePoint[2];
  return Math.abs(dx * planeNormal[0] + dy * planeNormal[1] + dz * planeNormal[2]);
}

/** Площадь треугольной грани */
function faceArea(positions: Float32Array, face: number): number {
  const base = face * 9;
  return triangleArea(
    [positions[base], positions[base + 1], positions[base + 2]],
    [positions[base + 3], positions[base + 4], positions[base + 5]],
    [positions[base + 6], positions[base + 7], positions[base + 8]],
  );
}

/**
 * Финальная страховка: треугольник, нормаль которого смотрит внутрь
 * относительно ближайшей исходной грани, разворачивается (b↔c).
 */
export function orientTriangles(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
  triangles: ReadonlyArray<[number, number, number]>,
): Array<[number, number, number]> {
  return triangles.map(([a, b, c]) => {
    const n = triangleNormal(corners[a], corners[b], corners[c]);
    const reference = outwardNormal(mesh, region, corners[a]);
    return n[0] * reference[0] + n[1] * reference[1] + n[2] * reference[2] < 0
      ? ([a, c, b] as [number, number, number])
      : [a, b, c];
  });
}
