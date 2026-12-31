/**
 * Dissolve рёбер (этап 4, X в режиме рёбер; поведение Blender
 * «Dissolve Edges»): рёбра исчезают, смежные грани сливаются в
 * многоугольники и ретриангулируются.
 *
 * Слой 1 (этот файл, часть «регионы»): классификация выбранных рёбер,
 * объединение граней в регионы (union-find через растворяемые рёбра) и
 * извлечение упорядоченного граничного контура каждого региона.
 * Слой 2 — ретриангуляция и сборка нового меша (dissolveEdges ниже).
 */
import type { EditableMesh } from '../mesh';
import { edgeKey, type EdgeTable } from './edges';

/** Регион слияния: грани, соединённые растворяемыми рёбрами */
export interface DissolveRegion {
  /** Исходные грани региона (по возрастанию индекса) */
  faces: number[];
  /**
   * Граничный контур: логические вершины в порядке обхода по winding
   * граней региона. Рёбра контура — пары (loop[i] → loop[i+1 mod n]).
   */
  loop: number[];
  /**
   * Для каждой вершины контура — репрезентативная физическая копия
   * внутри региона (для чтения positions/colors/uvs).
   */
  copyOf: number[];
}

interface HalfEdge {
  from: number;
  to: number;
  /** Копия вершины `from` в грани-носителе */
  copyFrom: number;
}

const halfKey = (h: HalfEdge): string => `${h.from}>${h.to}`;

/** Система непересекающихся множеств (union-find) с сжатием пути */
class DisjointSet {
  private parent = new Map<number, number>();

  find(x: number): number {
    const root = this.parent.get(x);
    if (root === undefined) {
      this.parent.set(x, x);
      return x;
    }
    if (root === x) return x;
    const top = this.find(root);
    this.parent.set(x, top);
    return top;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * Разбивает грани, соединённые выбранными рёбрами, на регионы слияния
 * и извлекает граничный контур каждого региона.
 *
 * Классификация выбранных рёбер (по Blender edbm_dissolve_edges_exec):
 *  - 2 смежные грани — растворяемое ребро (грани объединяются);
 *  - 1 смежная грань (граница меша) — пропускается (no-op);
 *  - >2 граней (non-manifold) — пропускается (растворение не выполняется);
 *  - ключ отсутствует в меша (устаревшее выделение) — пропускается (no-op).
 *
 * Вырожденный «флаг» — две зеркальные грани с общим набором вершин
 * (общие все три ребра): растворение их ребра схлопывает поверхность,
 * обе грани попадают в `droppedFaces` и удаляются целиком.
 *
 * Регион с пустым контуром (растворены все рёбра замкнутого меша)
 * не попадает в результат — dissolveEdges сохранит его грани как есть.
 * Сложный контур (вершина встречается в контуре дважды, «бабочка»)
 * — Error: v1 поддерживает только простые односвязные регионы.
 */
export interface DissolvePlan {
  regions: DissolveRegion[];
  /** Грани, отбрасываемые целиком (вырожденный «флаг» из 2 зеркальных граней) */
  droppedFaces: number[];
}

export function buildDissolveRegions(
  mesh: EditableMesh,
  edgeKeys: Set<string>,
  table: EdgeTable,
): DissolvePlan {
  const faceCount = mesh.positions.length / 9;
  const interior = new Set<string>();
  const droppedFaces = new Set<number>();

  for (const key of edgeKeys) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    if (edge.faces.length === 1) continue;
    if (edge.faces.length > 2) continue;
    if (
      edge.faces.length === 2 &&
      isDegenerateFlap(edge.faces[0].faceIndex, edge.faces[1].faceIndex, table)
    ) {
      droppedFaces.add(edge.faces[0].faceIndex);
      droppedFaces.add(edge.faces[1].faceIndex);
      continue;
    }
    for (const ref of edge.faces) {
      if (ref.faceIndex < 0 || ref.faceIndex >= faceCount) {
        throw new Error(`[thredit] dissolveEdges: edge table references face ${ref.faceIndex} out of range`);
      }
    }
    interior.add(key);
  }

  const ds = new DisjointSet();
  for (const key of interior) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    // «Флаговые» грани отбрасываются целиком — не включаем их в регионы,
    // иначе регион, содержащий отброшенную грань, не будет эмитирован
    // (дыра в меше): грань пропускается циклом сборки как dissolved,
    // но region.faces[0] никогда не достигается.
    if (edge.faces.some((ref) => droppedFaces.has(ref.faceIndex))) continue;
    ds.union(edge.faces[0].faceIndex, edge.faces[1].faceIndex);
  }

  const groups = new Map<number, Set<number>>();
  for (const key of interior) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    if (edge.faces.some((ref) => droppedFaces.has(ref.faceIndex))) continue;
    for (const ref of edge.faces) {
      const root = ds.find(ref.faceIndex);
      let group = groups.get(root);
      if (!group) {
        group = new Set();
        groups.set(root, group);
      }
      group.add(ref.faceIndex);
    }
  }

  const regions: DissolveRegion[] = [];
  for (const group of groups.values()) {
    const region = extractRegion(group, interior, table);
    if (region) regions.push(region);
  }
  regions.sort((a, b) => a.faces[0] - b.faces[0]);
  return { regions, droppedFaces: [...droppedFaces].sort((a, b) => a - b) };
}

/**
 * Вырожденный «флаг»: две грани с общим набором вершин (общие все три
 * ребра) — зеркальные дубликаты. Растворение их общего ребра схлопывает
 * поверхность: регион не триангулируется, обе грани отбрасываются.
 * Экспортируется для каскада dissolve (dissolveCascade.ts): флаговые
 * рёбра не порождают растворения вершин.
 */
export function isDegenerateFlap(faceA: number, faceB: number, table: EdgeTable): boolean {
  const edgesB = table.faceEdges[faceB];
  return table.faceEdges[faceA].every((key) => edgesB.includes(key));
}

/**
 * Извлекает регион: упорядоченный граничный контур (обход half-edge'ов
 * по winding граней региона) и репрезентативные копии вершин.
 * Старт — half-edge с минимальной вершиной `from` (детерминизм).
 * Возвращает null, если контур пуст.
 */
function extractRegion(
  faces: Set<number>,
  interior: Set<string>,
  table: EdgeTable,
): DissolveRegion | null {
  /** Логическая вершина → исходящие граничные half-edge'ы региона */
  const outgoing = new Map<number, HalfEdge[]>();
  for (const face of faces) {
    const logical = table.faceVertices[face];
    for (let i = 0; i < 3; i++) {
      const key = edgeKey(logical[i], logical[(i + 1) % 3]);
      if (interior.has(key)) continue;
      // Ребро между двумя гранями региона (не растворено) — не граница
      const edge = table.edges.get(key);
      if (edge && edge.faces.length === 2) {
        const other =
          edge.faces[0].faceIndex === face ? edge.faces[1].faceIndex : edge.faces[0].faceIndex;
        if (faces.has(other)) continue;
      }
      const half: HalfEdge = { from: logical[i], to: logical[(i + 1) % 3], copyFrom: face * 3 + i };
      let list = outgoing.get(half.from);
      if (!list) {
        list = [];
        outgoing.set(half.from, list);
      }
      list.push(half);
    }
  }

  const start = findStartHalf(outgoing);
  if (!start) return null;

  const used = new Set<string>([halfKey(start)]);
  const loop: number[] = [start.from];
  const copyOf: number[] = [start.copyFrom];
  let current = start;
  while (current.to !== start.from) {
    const candidates = outgoing.get(current.to) ?? [];
    const next = candidates.find((h) => !used.has(halfKey(h)));
    if (!next) {
      throw new Error('[thredit] dissolveEdges: complex region (broken boundary loop)');
    }
    used.add(halfKey(next));
    loop.push(current.to);
    copyOf.push(next.copyFrom);
    current = next;
  }
  if (used.size !== countHalfEdges(outgoing)) {
    throw new Error('[thredit] dissolveEdges: complex region (boundary has multiple loops)');
  }
  if (loop.length < 3) {
    throw new Error(`[thredit] dissolveEdges: degenerate region boundary (${loop.length} vertices)`);
  }

  return { faces: [...faces].sort((a, b) => a - b), loop, copyOf };
}

/** Стартовый half-edge: минимальный `from`, при равенстве — минимальный `to` */
function findStartHalf(outgoing: Map<number, HalfEdge[]>): HalfEdge | null {
  let best: HalfEdge | null = null;
  for (const list of outgoing.values()) {
    for (const half of list) {
      if (
        best === null ||
        half.from < best.from ||
        (half.from === best.from && half.to < best.to)
      ) {
        best = half;
      }
    }
  }
  return best;
}

function countHalfEdges(outgoing: Map<number, HalfEdge[]>): number {
  let count = 0;
  for (const list of outgoing.values()) count += list.length;
  return count;
}