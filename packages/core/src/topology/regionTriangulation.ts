/**
 * Ретриангуляция граничного контура растворённого региона.
 *
 * Контур региона (после растворения внутренних рёбер) — простой
 * полигональный цикл в 3D, обычно НЕПЛОСКИЙ (куб, сфера). Плоская
 * проекция такого контура может быть самопересекающейся, поэтому
 * пробуются несколько плоскостей проекции (Ньюэлл, координатные оси,
 * PCA) плюс веера от всех вершин; победитель выбирается по числу
 * дефектов в 3D:
 *  - вырожденные треугольники (нулевая площадь) — «сливеры» вдоль
 *    контура, срезающие внутрь тела;
 *  - перекрытия (сегмент используется больше двух треугольников);
 *  - треугольники с нормалью, смотрящей ВНУТРЬ относительно ближайшей
 *    исходной грани региона.
 * Остаточно перевёрнутые треугольники разворачиваются (b↔c) — иначе
 * невидимые из-за backface culling грани выглядели бы как дыра.
 */
import type { EditableMesh } from '../mesh';
import type { DissolveRegion } from './dissolve';
import { pairKey, triangulatePolygon3D } from './earClip';
import { computeFaceNormal, DEFAULT_TOPOLOGY_EPSILON, triangleArea, type Vec3 } from './helpers';

/** Штраф триангуляции: вырожденный треугольник / перекрытие сегментов */
const DEGENERATE_PENALTY = 1000;

/** Треугольники региона с выправленной ориентацией (наружу поверхности) */
export function triangulateRegion(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
): Array<[number, number, number]> {
  const candidates: Array<Array<[number, number, number]>> = [];
  // Пробуем несколько плоскостей проекции: неплоский контур («банан»
  // от полюса до полюса) прост обычно только в одной из них
  for (const normal of candidateProjectionNormals(corners)) {
    try {
      candidates.push(
        triangulatePolygon3D(corners, DEFAULT_TOPOLOGY_EPSILON, {
          projectionNormal: normal,
        }),
      );
    } catch {
      // проекция самопересекается / вырождена — пробуем следующую
    }
  }
  for (let apex = 0; apex < corners.length; apex++) {
    candidates.push(fan(corners, apex));
  }

  let best: { triangles: Array<[number, number, number]>; score: number } | null = null;
  for (const triangles of candidates) {
    const score = scoreTriangulation(mesh, region, corners, triangles);
    if (!best || score < best.score) best = { triangles, score };
    if (score === 0) break;
  }
  if (!best) {
    // Практически недостижимо: веер всегда валиден
    throw new Error('[thredit] dissolveFaces: triangulation failed for region contour');
  }
  return orientTriangles(mesh, region, corners, best.triangles);
}

/** Веерная триангуляция от вершины `apex` */
function fan(corners: readonly Vec3[], apex: number): Array<[number, number, number]> {
  const triangles: Array<[number, number, number]> = [];
  for (let i = 1; i < corners.length - 1; i++) {
    triangles.push([apex, (apex + i) % corners.length, (apex + i + 1) % corners.length]);
  }
  return triangles;
}

/** Нормаль треугольника по трём вершинам */
function triangleNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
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
function scoreTriangulation(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
  triangles: ReadonlyArray<readonly [number, number, number]>,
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
      const count = (usage.get(key) ?? 0) + 1;
      usage.set(key, count);
      if (count > 2) defects++;
    }
  }
  // Нормали треугольников против ближайшей исходной грани региона
  for (const [a, b, c] of triangles) {
    const n = triangleNormal(corners[a], corners[b], corners[c]);
    const reference = outwardNormal(mesh, region, corners[a]);
    if (n[0] * reference[0] + n[1] * reference[1] + n[2] * reference[2] < 0) defects++;
  }
  return defects * DEGENERATE_PENALTY + areaScore;
}

/**
 * «Наружная» нормаль в точке: нормаль исходной грани региона, чья
 * центроида ближе всего к точке.
 */
function outwardNormal(mesh: EditableMesh, region: DissolveRegion, point: Vec3): Vec3 {
  let best: Vec3 = [0, 0, 1];
  let bestDist = Infinity;
  for (const face of region.faces) {
    const base = face * 9;
    const cx = (mesh.positions[base] + mesh.positions[base + 3] + mesh.positions[base + 6]) / 3;
    const cy = (mesh.positions[base + 1] + mesh.positions[base + 4] + mesh.positions[base + 7]) / 3;
    const cz = (mesh.positions[base + 2] + mesh.positions[base + 5] + mesh.positions[base + 8]) / 3;
    const dx = cx - point[0];
    const dy = cy - point[1];
    const dz = cz - point[2];
    const dist = dx * dx + dy * dy + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      best = computeFaceNormal(mesh.positions, face);
    }
  }
  return best;
}

/**
 * Финальная страховка: треугольник, нормаль которого смотрит внутрь
 * относительно ближайшей исходной грани, разворачивается (b↔c).
 */
function orientTriangles(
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

/**
 * Кандидаты плоскостей проекции для ear clipping: нормаль Ньюэлла,
 * три координатные оси и направление наименьшей дисперсии (PCA).
 */
function candidateProjectionNormals(corners: readonly Vec3[]): Vec3[] {
  const result: Vec3[] = [];
  const push = (n: Vec3): void => {
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len > 1e-9) result.push([n[0] / len, n[1] / len, n[2] / len]);
  };
  // Нормаль Ньюэлла
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  push([nx, ny, nz]);
  // Координатные оси
  push([1, 0, 0]);
  push([0, 1, 0]);
  push([0, 0, 1]);
  // PCA: направление наименьшей дисперсии — степенные итерации на
  // (trace·I − C), чей старший собственный вектор соответствует
  // минимальному собственному значению ковариации C
  const cov = covariance(corners);
  const trace = cov[0] + cov[3] + cov[5];
  let v: Vec3 = [1, 0.37, 0.73];
  for (let iter = 0; iter < 32; iter++) {
    const x = (trace - cov[0]) * v[0] - cov[1] * v[1] - cov[2] * v[2];
    const y = -cov[1] * v[0] + (trace - cov[3]) * v[1] - cov[4] * v[2];
    const z = -cov[2] * v[0] - cov[4] * v[1] + (trace - cov[5]) * v[2];
    const len = Math.hypot(x, y, z);
    if (len < 1e-12) break;
    v = [x / len, y / len, z / len];
  }
  push(v);
  return result;
}

/** Матрица ковариации вершин (относительно центроида), упаковка [xx,xy,xz,yy,yz,zz] */
function covariance(corners: readonly Vec3[]): number[] {
  const n = corners.length;
  const cx = corners.reduce((s, p) => s + p[0], 0) / n;
  const cy = corners.reduce((s, p) => s + p[1], 0) / n;
  const cz = corners.reduce((s, p) => s + p[2], 0) / n;
  const c = [0, 0, 0, 0, 0, 0];
  for (const p of corners) {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    const dz = p[2] - cz;
    c[0] += dx * dx;
    c[1] += dx * dy;
    c[2] += dx * dz;
    c[3] += dy * dy;
    c[4] += dy * dz;
    c[5] += dz * dz;
  }
  return c;
}
