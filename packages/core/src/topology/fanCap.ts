/**
 * Плоские веера-крышки (торцы цилиндра/конуса) и расширение выделения
 * грани до всего веера — эмуляция выделения n-gon'а, как в Blender.
 *
 * Центр веера локально не отличим от внутренней вершины триангулированной
 * сетки квадов (те же валентность и копланарность), поэтому используется
 * признак «мостикового цикла»: соседи центра соединены по кругу рёбрами
 * (ободом крышки). У внутренней вершины сетки квадов цикл не замыкается
 * из-за диагоналей соседних квадов.
 */
import type { EdgeTable, MeshEdge } from './edges';

/** Порог копланарности нормалей двух треугольников */
export const COPLANAR_EPSILON = 1e-5;

/** Нормаль треугольника (не нормализована) по неиндексированному positions */
export function faceNormal(positions: Float32Array, faceIndex: number): [number, number, number] {
  const o = faceIndex * 3;
  const ux = positions[(o + 1) * 3] - positions[o * 3];
  const uy = positions[(o + 1) * 3 + 1] - positions[o * 3 + 1];
  const uz = positions[(o + 1) * 3 + 2] - positions[o * 3 + 2];
  const vx = positions[(o + 2) * 3] - positions[o * 3];
  const vy = positions[(o + 2) * 3 + 1] - positions[o * 3 + 1];
  const vz = positions[(o + 2) * 3 + 2] - positions[o * 3 + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/** Копланарны ли нормали двух треугольников (в пределах COPLANAR_EPSILON) */
export function normalsCoplanar(a: [number, number, number], b: [number, number, number]): boolean {
  const la = Math.hypot(a[0], a[1], a[2]);
  const lb = Math.hypot(b[0], b[1], b[2]);
  if (la === 0 || lb === 0) return false;
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
  return dot > 1 - COPLANAR_EPSILON;
}

/**
 * Низкоуровневые структуры для детектора центров вееров. EdgeTable
 * удовлетворяет этому интерфейсу структурно, поэтому детектор можно
 * строить как из локальных данных extractEdges, так и из готовой таблицы.
 */
export interface FanCenterInput {
  edges: Map<string, MeshEdge>;
  vertexEdges: Map<number, string[]>;
  faceVertices: number[][];
  positions: Float32Array;
}

/**
 * Фабрика детектора центра веера с мемоизацией по вершине.
 * Вершина — центр веера, если:
 *  - все инцидентные грани содержат её (все рёбра — спицы);
 *  - все эти грани копланарны (кривой веер — полюс сферы, апекс
 *    конуса — отпадает);
 *  - соседи вершины соединены по кругу «мостиковыми» рёбрами —
 *    ребро-мостик лежит либо в грани с центром, либо в грани другой
 *    плоскости (боковая стенка); у каждого соседа ровно 2 мостика.
 */
export function createFanCenterDetector(
  input: FanCenterInput,
): (vertex: number) => boolean {
  const { edges, vertexEdges, faceVertices, positions } = input;
  const cache = new Map<number, boolean>();

  return (vertex: number): boolean => {
    const cached = cache.get(vertex);
    if (cached !== undefined) return cached;
    const keys = vertexEdges.get(vertex) ?? [];
    let result = false;
    const degree = keys.length;
    if (degree >= 3) {
      const incident = new Set<number>();
      for (const key of keys) {
        const edge = edges.get(key);
        if (!edge) continue;
        for (const ref of edge.faces) incident.add(ref.faceIndex);
      }
      // Все грани содержат центр (иначе часть рёбер — не спицы)
      if (incident.size === degree) {
        const first = faceNormal(positions, [...incident][0]);
        let coplanar = true;
        for (const face of incident) {
          if (!normalsCoplanar(first, faceNormal(positions, face))) {
            coplanar = false;
            break;
          }
        }
        if (coplanar) {
          const neighbors = new Set<number>();
          for (const key of keys) {
            const edge = edges.get(key);
            if (!edge) continue;
            if (edge.a !== vertex) neighbors.add(edge.a);
            if (edge.b !== vertex) neighbors.add(edge.b);
          }
          result = true;
          for (const x of neighbors) {
            let bridges = 0;
            for (const ek of vertexEdges.get(x) ?? []) {
              const e = edges.get(ek);
              if (!e) continue;
              const other = e.a === x ? e.b : e.a;
              if (other === vertex || !neighbors.has(other)) continue;
              const isBridge = e.faces.every((ref) => {
                if (faceVertices[ref.faceIndex].includes(vertex)) return true;
                return !normalsCoplanar(first, faceNormal(positions, ref.faceIndex));
              });
              if (isBridge) bridges++;
            }
            if (bridges !== 2) {
              result = false;
              break;
            }
          }
        }
      }
    }
    cache.set(vertex, result);
    return result;
  };
}

/** Детекторы, мемоизированные по таблице (WeakMap — таблицы пересоздаются) */
const detectors = new WeakMap<EdgeTable, (vertex: number) => boolean>();

function detectorFor(table: EdgeTable): (vertex: number) => boolean {
  let detector = detectors.get(table);
  if (!detector) {
    detector = createFanCenterDetector(table);
    detectors.set(table, detector);
  }
  return detector;
}

/** Все грани, инцидентные логической вершине */
export function vertexFaces(table: EdgeTable, vertex: number): number[] {
  const faces: number[] = [];
  for (const key of table.vertexEdges.get(vertex) ?? []) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    for (const ref of edge.faces) faces.push(ref.faceIndex);
  }
  return faces;
}

/**
 * Грани торца (плоского веера), содержащие faceIndex, или null, если
 * грань не принадлежит вееру (квад, боковая поверхность, кривой полюс).
 * Веер — это все грани вокруг центра веера; каждая из них его содержит.
 */
export function capFaces(table: EdgeTable, faceIndex: number): number[] | null {
  const isFanCenter = detectorFor(table);
  for (const vertex of table.faceVertices[faceIndex] ?? []) {
    if (!isFanCenter(vertex)) continue;
    return [...new Set(vertexFaces(table, vertex))];
  }
  return null;
}

/**
 * Мемоизированный резолвер торцов по таблице — для подсветки hover'а,
 * где грань разворачивается на каждое событие курсора.
 */
export function createCapResolver(
  table: EdgeTable,
): (faceIndex: number) => number[] | null {
  const cache = new Map<number, number[] | null>();
  return (faceIndex: number): number[] | null => {
    const cached = cache.get(faceIndex);
    if (cached !== undefined) return cached;
    const cap = capFaces(table, faceIndex);
    cache.set(faceIndex, cap);
    return cap;
  };
}

