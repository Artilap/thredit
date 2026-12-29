/**
 * Карта объединения вершин (weld map).
 *
 * В неиндексированной геометрии одна логическая вершина имеет несколько
 * копий — по одной на каждую смежную грань. Вершины с совпадающими
 * (с точностью до epsilon) координатами считаются одной логической
 * вершиной. Основа для выделения рёбер и совместных трансформаций.
 */
export interface VertexWeldMap {
  /** Индекс копии вершины → индекс логической вершины */
  logicalIndices: Int32Array;
  /** Количество логических вершин */
  logicalCount: number;
  /** Логическая вершина → индексы всех её копий */
  copies: number[][];
}

/** Дефолтный эпсилон сваривания, в мировых единицах */
export const DEFAULT_WELD_EPSILON = 1e-6;

function quantizeKey(x: number, y: number, z: number, epsilon: number): string {
  return `${Math.round(x / epsilon)},${Math.round(y / epsilon)},${Math.round(z / epsilon)}`;
}

/**
 * Строит карту объединения вершин по массиву positions
 * (3 float на копию вершины). Чистая функция, O(n).
 */
export function buildVertexWeldMap(
  positions: Float32Array,
  epsilon: number = DEFAULT_WELD_EPSILON,
): VertexWeldMap {
  if (positions.length % 3 !== 0) {
    throw new Error('[thredit] positions length must be a multiple of 3');
  }
  const copyCount = positions.length / 3;
  const logicalIndices = new Int32Array(copyCount);
  const keyToLogical = new Map<string, number>();
  const copies: number[][] = [];

  for (let i = 0; i < copyCount; i++) {
    const key = quantizeKey(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], epsilon);
    let logical = keyToLogical.get(key);
    if (logical === undefined) {
      logical = copies.length;
      keyToLogical.set(key, logical);
      copies.push([]);
    }
    logicalIndices[i] = logical;
    copies[logical].push(i);
  }

  return { logicalIndices, logicalCount: copies.length, copies };
}

/** Индекс первой копии логической вершины — для чтения её координат */
export function firstCopyOf(weld: VertexWeldMap, logicalIndex: number): number {
  const copies = weld.copies[logicalIndex];
  if (!copies || copies.length === 0) {
    throw new Error(`[thredit] logical vertex ${logicalIndex} has no copies`);
  }
  return copies[0];
}

/** Координаты логической вершины (по первой копии) */
export function logicalPosition(
  positions: Float32Array,
  weld: VertexWeldMap,
  logicalIndex: number,
): [number, number, number] {
  const copy = firstCopyOf(weld, logicalIndex);
  return [positions[copy * 3], positions[copy * 3 + 1], positions[copy * 3 + 2]];
}

/**
 * Собранные координаты всех логических вершин:
 * 3 float на логическую вершину, порядок — по индексу.
 */
export function buildLogicalPositions(
  positions: Float32Array,
  weld: VertexWeldMap,
): Float32Array {
  const out = new Float32Array(weld.logicalCount * 3);
  for (let v = 0; v < weld.logicalCount; v++) {
    const copy = firstCopyOf(weld, v);
    out[v * 3] = positions[copy * 3];
    out[v * 3 + 1] = positions[copy * 3 + 1];
    out[v * 3 + 2] = positions[copy * 3 + 2];
  }
  return out;
}