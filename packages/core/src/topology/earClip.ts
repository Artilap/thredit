/**
 * Триангуляция простого полигона в 3D (этап 4, dissolve): отсечение ушей.
 * Полигон задаётся вершинами контура в порядке обхода (winding граней
 * региона сохраняется в выходных треугольниках).
 *
 * Алгоритм: нормаль Ньюэлла → базис плоскости → проекция в 2D →
 * классический ear clipping с проверкой выпуклости и отсутствия
 * других вершин внутри уха. Возвращает тройки индексов входного
 * массива в исходном порядке обхода.
 *
 * Для неплоского контура (ребро между гранями в разных плоскостях,
 * например на кубе или сфере) проекция на среднюю плоскость может быть
 * самопересекающейся — тогда ear clipping не находит уха. В этом случае
 * с опцией `fallbackFan` оставшееся кольцо триангулируется веером от
 * первой вершины: топологически корректная триангуляция с сохранением
 * winding, но геометрия («поверхность») определяется этим веером.
 */
import { DEFAULT_TOPOLOGY_EPSILON, normalizeVec3, type Vec3 } from './helpers';

/** Векторное произведение */
function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Нормаль полигона методом Ньюэлла (устойчива к невыпуклости) */
function newellNormal(vertices: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return normalizeVec3([x, y, z]);
}

const cross2 = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;

/**
 * Триангулирует полигон. `vertices` — координаты контура в порядке
 * обхода (минимум 3, ненулевая площадь). Возвращает тройки индексов
 * `vertices`; ориентация треугольников повторяет ориентацию контура.
 * Бросает Error для вырожденного/несамопересекающегося полигона,
 * если не включён `fallbackFan` (веер для оставшегося кольца).
 */
export interface TriangulatePolygonOptions {
  /** Fallback: веерная триангуляция, если ear clipping не нашёл уха */
  fallbackFan?: boolean;
  /**
   * Запрещённые пары индексов вершин полигона (ключ "i-j", i<j):
   * диагонали, которые нельзя создавать (растворённые рёбра региона).
   * Ухо с такой диагональю пропускается; веер выбирает вершину,
   * веерные рёбра которой не запрещены.
   */
  forbiddenPairs?: ReadonlySet<string>;
  /**
   * Нормаль плоскости проекции. По умолчанию — нормаль Ньюэлла; для
   * неплоских контуров можно передать альтернативную (например,
   * направление наименьшей дисперсии вершин), чтобы проекция была
   * простым полигоном.
   */
  projectionNormal?: Vec3;
}

/** Ключ пары индексов ("i-j", отсортировано) для forbiddenPairs */
export function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function triangulatePolygon3D(
  vertices: readonly Vec3[],
  epsilon: number = DEFAULT_TOPOLOGY_EPSILON,
  options: TriangulatePolygonOptions = {},
): Array<[number, number, number]> {
  const n = vertices.length;
  if (n < 3) {
    throw new Error(`[thredit] triangulatePolygon3D: polygon needs ≥3 vertices, got ${n}`);
  }
  const normal = options.projectionNormal
    ? normalizeVec3(options.projectionNormal)
    : newellNormal(vertices);
  if (dot(normal, normal) < 0.5) {
    throw new Error('[thredit] triangulatePolygon3D: degenerate polygon (zero-area contour)');
  }
  // Базис плоскости: u — произвольный перпендикуляр к нормали, w = n × u
  const ref: Vec3 = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalizeVec3(cross(normal, ref));
  const w = cross(normal, u);
  const xs = vertices.map((p) => dot(p, u));
  const ys = vertices.map((p) => dot(p, w));

  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area2 += cross2(xs[i], ys[i], xs[j], ys[j]);
  }
  if (Math.abs(area2) < 2 * epsilon) {
    throw new Error('[thredit] triangulatePolygon3D: degenerate polygon (zero projected area)');
  }
  const orientation = Math.sign(area2);

  /** Текущие индексы контура (в порядке обхода) */
  const ring: number[] = [...Array(n).keys()];
  const triangles: Array<[number, number, number]> = [];
  let guard = 0;
  const guardLimit = n * n;
  while (ring.length > 3) {
    if (guard++ > guardLimit) {
      throw new Error('[thredit] triangulatePolygon3D: ear clipping did not converge');
    }
    const ear = findEar(ring, xs, ys, orientation, epsilon, options.forbiddenPairs);
    if (ear < 0) {
      if (options.fallbackFan) {
        // Неплоский контур: проекция самопересекается — веер от вершины,
        // не создающей запрещённых рёбер, сохраняет порядок обхода и топологию
        fanRing(ring, triangles, options.forbiddenPairs);
        return triangles;
      }
      throw new Error('[thredit] triangulatePolygon3D: no ear found (non-simple polygon?)');
    }
    const count = ring.length;
    const prev = ring[(ear - 1 + count) % count];
    const cur = ring[ear];
    const next = ring[(ear + 1) % count];
    triangles.push([prev, cur, next]);
    ring.splice(ear, 1);
  }
  triangles.push([ring[0], ring[1], ring[2]]);
  return triangles;
}

/** Веерная триангуляция кольца: вершина веера не создаёт запрещённых рёбер */
function fanRing(
  ring: readonly number[],
  triangles: Array<[number, number, number]>,
  forbidden?: ReadonlySet<string>,
): void {
  const n = ring.length;
  for (let apex = 0; apex < n; apex++) {
    if (forbidden && fanHasForbiddenPair(ring, apex, forbidden)) continue;
    for (let i = 1; i < n - 1; i++) {
      triangles.push([ring[apex], ring[(apex + i) % n], ring[(apex + i + 1) % n]]);
    }
    return;
  }
  throw new Error(
    '[thredit] triangulatePolygon3D: cannot triangulate without recreating a dissolved edge',
  );
}

/** Создаёт ли веер из вершины `apex` запрещённое ребро */
function fanHasForbiddenPair(
  ring: readonly number[],
  apex: number,
  forbidden: ReadonlySet<string>,
): boolean {
  for (const other of ring) {
    if (other === ring[apex]) continue;
    if (forbidden.has(pairKey(ring[apex], other))) return true;
  }
  return false;
}

/**
 * Ищет «ухо»: вершина выпуклая (знак поворота совпадает с ориентацией
 * полигона) и никакая другая вершина кольца не лежит внутри треугольника
 * (точки на границе тоже считаются блокирующими).
 * Возвращает позицию в `ring` или -1.
 */
function findEar(
  ring: readonly number[],
  xs: readonly number[],
  ys: readonly number[],
  orientation: number,
  epsilon: number,
  forbidden?: ReadonlySet<string>,
): number {
  const count = ring.length;
  for (let i = 0; i < count; i++) {
    const prev = ring[(i - 1 + count) % count];
    const cur = ring[i];
    const next = ring[(i + 1) % count];
    // Ухо создаёт диагональ (prev, next) — она не должна быть запрещённой
    if (forbidden && forbidden.has(pairKey(prev, next))) continue;
    if (!isConvex(xs, ys, prev, cur, next, orientation, epsilon)) continue;
    if (containsOtherVertex(ring, xs, ys, prev, cur, next, orientation, epsilon)) continue;
    return i;
  }
  return -1;
}

function isConvex(
  xs: readonly number[],
  ys: readonly number[],
  prev: number,
  cur: number,
  next: number,
  orientation: number,
  epsilon: number,
): boolean {
  const turn = cross2(
    xs[cur] - xs[prev],
    ys[cur] - ys[prev],
    xs[next] - xs[cur],
    ys[next] - ys[cur],
  );
  return turn * orientation > epsilon;
}

function containsOtherVertex(
  ring: readonly number[],
  xs: readonly number[],
  ys: readonly number[],
  prev: number,
  cur: number,
  next: number,
  orientation: number,
  epsilon: number,
): boolean {
  for (const j of ring) {
    if (j === prev || j === cur || j === next) continue;
    if (isInsideTriangle(xs[j], ys[j], xs, ys, prev, cur, next, orientation, epsilon)) {
      return true;
    }
  }
  return false;
}

/** Точка внутри треугольника или на его границе (с допуском epsilon) */
function isInsideTriangle(
  px: number,
  py: number,
  xs: readonly number[],
  ys: readonly number[],
  a: number,
  b: number,
  c: number,
  orientation: number,
  epsilon: number,
): boolean {
  const edges: Array<[number, number]> = [
    [a, b],
    [b, c],
    [c, a],
  ];
  for (const [from, to] of edges) {
    const side = cross2(xs[to] - xs[from], ys[to] - ys[from], px - xs[from], py - ys[from]);
    if (side * orientation < -epsilon) return false;
  }
  return true;
}