/**
 * Ретриангуляция граничного контура растворённого региона.
 *
 * Контур региона (после растворения внутренних рёбер) — простой
 * полигональный цикл в 3D, обычно НЕПЛОСКИЙ (куб, сфера). Победитель
 * среди кандидатов выбирается по дефектам в 3D (см. regionScoring.ts):
 *  1) surfaceEarClip — ear clipping без проекции, прямо по поверхности
 *     (ухо валидно, если его нормаль параллельна локальной поверхности).
 *     Единственный рабочий кандидат для контуров-«обёрток» вокруг тела
 *     (полюсные регионы сферы: сектор + обе крышки) — ни одна плоская
 *     проекция не даёт простого полигона;
 *  2) ear clipping в нескольких плоскостях проекции (regionProjections.ts);
 *  3) веера от всех вершин контура.
 * Остаточно перевёрнутые треугольники разворачиваются (b↔c) — иначе
 * невидимые из-за backface culling грани выглядели бы как дыра.
 *
 * Опция `forbiddenPairs` запрещает создавать заданные диагонали контура
 * (растворённые рёбра региона и существующие рёбра сетки) — используется
 * dissolveEdges, чтобы ретриангуляция не восстанавливала растворённые
 * рёбра и не порождала не-манифольдные рёбра.
 */
import type { EditableMesh } from '../mesh';
import type { DissolveRegion } from './dissolve';
import { pairKey, triangulatePolygon3D } from './earClip';
import { DEFAULT_TOPOLOGY_EPSILON, triangleArea, type Vec3 } from './helpers';
import {
  COS_SURFACE_SIMILAR,
  orientTriangles,
  outwardNormal,
  scoreTriangulation,
  triangleNormal,
} from './regionScoring';
import { candidateProjectionNormals } from './regionProjections';

export interface TriangulateRegionOptions {
  /**
   * Запрещённые пары индексов контура (ключ "i-j", i<j) — диагонали,
   * которые нельзя создавать. Ear clipping пропускает уши с такой
   * диагональю; веера с запрещённой хордой штрафуются скорингом.
   */
  forbiddenPairs?: ReadonlySet<string>;
}

/** Треугольники региона с выправленной ориентацией (наружу поверхности) */
export function triangulateRegion(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
  options: TriangulateRegionOptions = {},
): Array<[number, number, number]> {
  const forbidden = options.forbiddenPairs;
  const candidates: Array<Array<[number, number, number]>> = [];
  try {
    candidates.push(surfaceEarClip(mesh, region, corners, forbidden));
  } catch {
    // контур не режется по поверхности (например, слишком невыпуклый) —
    // остаются проекции и веера
  }
  // Плоские проекции: неплоский контур («банан» от полюса до полюса)
  // прост обычно только в одной из них
  for (const normal of candidateProjectionNormals(corners)) {
    try {
      candidates.push(
        triangulatePolygon3D(corners, DEFAULT_TOPOLOGY_EPSILON, {
          projectionNormal: normal,
          forbiddenPairs: forbidden,
        }),
      );
    } catch {
      // проекция самопересекается / вырождена — пробуем следующую
    }
  }
  // Веера от всех вершин; веера, создающие запрещённые хорды, идут после
  // свободных (штраф задаёт скоринг)
  const freeFans: Array<Array<[number, number, number]>> = [];
  const restrictedFans: Array<Array<[number, number, number]>> = [];
  for (let apex = 0; apex < corners.length; apex++) {
    const triangles = fan(corners, apex);
    if (forbidden && fanCreatesForbiddenPair(corners.length, apex, forbidden)) {
      restrictedFans.push(triangles);
    } else {
      freeFans.push(triangles);
    }
  }
  candidates.push(...freeFans, ...restrictedFans);

  let best: { triangles: Array<[number, number, number]>; score: number } | null = null;
  for (const triangles of candidates) {
    const score = scoreTriangulation(mesh, region, corners, triangles, forbidden);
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

/** Создаёт ли веер из вершины `apex` хоть одну запрещённую диагональ */
function fanCreatesForbiddenPair(
  count: number,
  apex: number,
  forbidden: ReadonlySet<string>,
): boolean {
  for (let other = 0; other < count; other++) {
    if (other === apex) continue;
    if (forbidden.has(pairKey(other, apex))) return true;
  }
  return false;
}

/**
 * Ear clipping без проекции, прямо по поверхности: на каждом шаге срезается
 * ухо (a,b,c), нормаль которого примерно параллельна нормали исходной грани,
 * ближайшей к b (n·ref ≥ COS_SURFACE_SIMILAR). Приоритет — максимальная
 * похожесть с поверхностью, при равенстве — большая площадь: сначала
 * срезаются «плоские» уши (лестницы между цепочками контура), длинные
 * переправы остаются на конец. Если валидных ушей нет, срезается ухо с
 * максимальной похожестью (гарантия прогресса) — итоговое качество всё
 * равно оценивается общим скорингом среди всех кандидатов.
 */
function surfaceEarClip(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
  forbidden: ReadonlySet<string> | undefined,
): Array<[number, number, number]> {
  const similarity = (a: number, b: number, c: number): number => {
    const n = triangleNormal(corners[a], corners[b], corners[c]);
    const reference = outwardNormal(mesh, region, corners[b]);
    return n[0] * reference[0] + n[1] * reference[1] + n[2] * reference[2];
  };
  const ring: number[] = corners.map((_, i) => i);
  const triangles: Array<[number, number, number]> = [];
  while (ring.length > 3) {
    let bestEar = -1;
    let bestSim = -Infinity;
    let bestArea = -1;
    let fallbackEar = -1;
    let fallbackSim = -Infinity;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[(k + ring.length - 1) % ring.length];
      const b = ring[k];
      const c = ring[(k + 1) % ring.length];
      if (forbidden?.has(pairKey(Math.min(a, c), Math.max(a, c)))) continue;
      const area = triangleArea(corners[a], corners[b], corners[c]);
      if (area < DEFAULT_TOPOLOGY_EPSILON) continue;
      const sim = similarity(a, b, c);
      if (sim > fallbackSim) {
        fallbackSim = sim;
        fallbackEar = k;
      }
      if (sim < COS_SURFACE_SIMILAR) continue;
      if (sim > bestSim || (sim === bestSim && area > bestArea)) {
        bestSim = sim;
        bestArea = area;
        bestEar = k;
      }
    }
    const cut = bestEar >= 0 ? bestEar : fallbackEar;
    if (cut < 0) {
      // все уши вырождены или под запрещёнными парами — кандидат не удался
      throw new Error('[thredit] regionTriangulation: no cuttable surface ear');
    }
    const b = ring[cut];
    const a = ring[(cut + ring.length - 1) % ring.length];
    const c = ring[(cut + 1) % ring.length];
    triangles.push([a, b, c]);
    ring.splice(cut, 1);
  }
  triangles.push([ring[0], ring[1], ring[2]]);
  return triangles;
}
