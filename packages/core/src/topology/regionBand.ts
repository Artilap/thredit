/**
 * Триангуляция региона-«кольца» (annulus): граница региона состоит из
 * двух простых циклов (например, полный ряд граней вокруг сферы после
 * dissolve — верхняя и нижняя окружности). Заполнение — «переправа»
 * (bridge): шов между контурами выбирается динамическим программированием
 * (минимум суммарной стоимости треугольников), ровно |A|+|B|
 * треугольников, каждый новый поперечный сегмент используется двумя
 * треугольниками (манифольд гарантирован).
 *
 * Ориентация: оба контура извлечены по winding граней региона
 * (интерьер слева при взгляде снаружи). Тогда треугольники переправы с
 * обходом ПРОТИВ направления контуров дают нормали наружу (как у исходных
 * граней региона); остаточно перевёрнутые разворачивает orientTriangles
 * по ближайшей исходной грани.
 */
import type { EditableMesh } from '../mesh';
import type { DissolveRegion } from './dissolve';
import { DEFAULT_TOPOLOGY_EPSILON, triangleArea, type Vec3 } from './helpers';
import { orientTriangles } from './regionScoring';

/**
 * Заполняет полосу между двумя контурами. `loopA`/`loopB` — индексы
 * вершин в `corners` (плоский массив: вершины основного контура, затем
 * дополнительного). Возвращает треугольники с индексами `corners`.
 */
export function triangulateBand(
  mesh: EditableMesh,
  region: DissolveRegion,
  corners: readonly Vec3[],
  loopA: readonly number[],
  loopB: readonly number[],
): Array<[number, number, number]> {
  const n = loopA.length;
  const m = loopB.length;
  if (n < 3 || m < 3) {
    throw new Error(
      `[thredit] regionBand: band loops too short (A=${n}, B=${m}, need >= 3 each)`,
    );
  }
  // Стартовая пара — ближайшие вершины контуров (детерминизм: строгий <)
  let i0 = 0;
  let j0 = 0;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const d = dist2(corners[loopA[i]], corners[loopB[j]]);
      if (d < best) {
        best = d;
        i0 = i;
        j0 = j;
      }
    }
  }

  // Выбор шва — динамическое программирование по развёрнутой решётке
  // (u, v): сколько рёбер контуров поглощено. Жадный «zipper» здесь
  // не годится: на симметричном кольце (сфера) равные диагонали дают
  // серию ничьих, смещающих шов, и рёбра переправы «расползаются» через
  // тело (треугольники-переправы внутрь). DP минимизирует суммарную
  // стоимость (квадраты длин рёбер + штраф вырожденности) глобально и
  // гарантирует локальность шва.
  //
  // ВАЖНО: контуры границы замкнутой поверхности обходятся в ПРОТИВО-
  // ПОЛОЖНЫх направлениях (интерьер у обоих слева ⇒ по азимуту A идёт
  // «вперёд», B — «назад»). Поглощать рёбра B в прямом порядке индексов —
  // значит marchировать по азимуту навстречу A: шов закручивается вокруг
  // кольца. Поэтому B разворачивается (bIndex идёт по убыванию индексов),
  // и оба шва marchируют параллельно; формулы winding при этом по-прежнему
  // дают нормали наружу (см. вывод ниже).
  // Состояние (u, v): a = loopA[(i0+u) % n], b = loopB[(j0-v+m) % m].
  const inf = Infinity;
  const cost: number[][] = Array.from({ length: n + 1 }, () =>
    Array.from({ length: m + 1 }, () => inf),
  );
  const from: number[][] = Array.from({ length: n + 1 }, () =>
    Array.from({ length: m + 1 }, () => -1),
  );
  const aIndex = (u: number) => loopA[(i0 + u) % n];
  const bIndex = (v: number) => loopB[(((j0 - v) % m) + m) % m];
  const triCost = (p: number, q: number, r: number): number => {
    const c =
      dist2(corners[p], corners[q]) + dist2(corners[q], corners[r]) + dist2(corners[r], corners[p]);
    return triangleArea(corners[p], corners[q], corners[r]) < DEFAULT_TOPOLOGY_EPSILON
      ? c + 1e3
      : c;
  };
  cost[0][0] = 0;
  for (let u = 0; u <= n; u++) {
    for (let v = 0; v <= m; v++) {
      const cur = cost[u][v];
      if (cur === inf) continue;
      if (u < n) {
        const next = cur + triCost(aIndex(u + 1), aIndex(u), bIndex(v));
        if (next < cost[u + 1][v]) {
          cost[u + 1][v] = next;
          from[u + 1][v] = 0; // пришло поглощением ребра A
        }
      }
      if (v < m) {
        const next = cur + triCost(bIndex(v + 1), bIndex(v), aIndex(u));
        if (next < cost[u][v + 1]) {
          cost[u][v + 1] = next;
          from[u][v + 1] = 1; // пришло поглощением ребра B
        }
      }
    }
  }

  // Восстановление пути (n, m) → (0, 0) и сборка треугольников в прямом
  // порядке: поглощение ребра A: (a_{u+1}, a_u, b_v); ребра B (в
  // развёрнутом порядке): (b_{v+1}, b_v, a_u). Обход против направления
  // каждого геометрического ребра даёт нормали наружу (как у исходных
  // граней региона); остаточно перевёрнутые ловит orientTriangles.
  const steps: number[] = [];
  let u = n;
  let v = m;
  while (u > 0 || v > 0) {
    const prev = from[u][v];
    steps.push(prev);
    if (prev === 0) u--;
    else v--;
  }
  steps.reverse();
  const triangles: Array<[number, number, number]> = [];
  let ru = 0;
  let rv = 0;
  for (const step of steps) {
    if (step === 0) {
      triangles.push([aIndex(ru + 1), aIndex(ru), bIndex(rv)]);
      ru++;
    } else {
      triangles.push([bIndex(rv + 1), bIndex(rv), aIndex(ru)]);
      rv++;
    }
  }
  return orientTriangles(mesh, region, corners, triangles);
}

function dist2(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}
