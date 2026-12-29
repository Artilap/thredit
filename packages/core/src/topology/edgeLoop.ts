import type { EdgeTable, MeshEdge } from './edges';

/**
 * Шаг по циклу рёбер: из ребра через смежный квад в противоположное
 * граничное ребро. Квад — пара копланарных треугольников с общей
 * диагональю (см. `EdgeTable.quadMate`).
 */
interface LoopStep {
  nextKey: string;
  /** Грань, через которую нужно продолжать обход (вне пересечённого квада) */
  crossFace: number;
}

/**
 * Противоположное граничное ребро квада, содержащего `crossFaceIndex`,
 * при шаге из ребра `edgeKeyStr`. Следующий обход продолжается через
 * грань следующего ребра, не принадлежащую только что пересечённому
 * кваду — иначе цикл вырождается в «туда-обратно» внутри одного квада.
 */
function quadStep(table: EdgeTable, edgeKeyStr: string, crossFaceIndex: number): LoopStep | null {
  const edge = table.edges.get(edgeKeyStr);
  if (!edge) return null;
  const mate = table.quadMate[crossFaceIndex];
  if (mate === -1) return null;

  const boundary = new Set<string>();
  for (const face of [crossFaceIndex, mate]) {
    for (const key of table.faceEdges[face]) boundary.add(key);
  }
  for (const key of boundary) {
    if (key === edgeKeyStr) continue;
    const candidate = table.edges.get(key);
    if (!candidate) continue;
    // Противоположное ребро не имеет общих логических вершин с текущим
    if (
      candidate.a !== edge.a &&
      candidate.a !== edge.b &&
      candidate.b !== edge.a &&
      candidate.b !== edge.b
    ) {
      // Грань продолжения — сосед следующего ребра вне пересечённого квада
      const nextFace = candidate.faces.find(
        (ref) => ref.faceIndex !== crossFaceIndex && ref.faceIndex !== mate,
      );
      if (!nextFace) return null; // ребро принадлежит только кваду — тупик
      return { nextKey: key, crossFace: nextFace.faceIndex };
    }
  }
  return null;
}

/**
 * Выделяет цикл рёбер начиная с `startKey` (Alt+клик).
 * Обход идёт в обе стороны через квад-структуру; если одна из сторон
 * замкнулась в цикл, вторая не обходится. На чисто треугольных мешах
 * или от диагонали квада цикл вырождается в одно ребро.
 */
export function selectEdgeLoop(table: EdgeTable, startKey: string): Set<string> {
  const start = table.edges.get(startKey);
  if (!start) return new Set();
  const result = new Set<string>([startKey]);

  for (const faceRef of start.faces) {
    let currentKey = startKey;
    let crossFace = faceRef.faceIndex;
    let closed = false;
    for (let step = 0; step <= table.edges.size; step++) {
      const next = quadStep(table, currentKey, crossFace);
      if (!next) break;
      if (next.nextKey === startKey) {
        closed = true;
        break;
      }
      if (result.has(next.nextKey)) break;
      result.add(next.nextKey);
      currentKey = next.nextKey;
      crossFace = next.crossFace;
    }
    if (closed) break;
  }
  return result;
}

/** Поиск ребра таблицы по ключу (удобно для отладки и тестов) */
export function getEdge(table: EdgeTable, key: string): MeshEdge | undefined {
  return table.edges.get(key);
}

/**
 * Ключ ребра-диагонали квада: его две смежные грани — взаимные
 * quadMate. Возвращает первый найденный или null.
 */
export function findQuadDiagonalKey(table: EdgeTable): string | null {
  for (const edge of table.edges.values()) {
    if (edge.faces.length !== 2) continue;
    const [first, second] = edge.faces;
    if (table.quadMate[first.faceIndex] === second.faceIndex) return edge.key;
  }
  return null;
}