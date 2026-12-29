import type { EdgeTable, MeshEdge } from './edges';

/**
 * Шаг по кольцу рёбер (edge ring): из ребра через смежный квад в
 * противоположное граничное ребро. Квад — пара копланарных
 * треугольников с общей диагональю (см. `EdgeTable.quadMate`).
 */
interface RingStep {
  nextKey: string;
  /**
   * Грань, через которую нужно продолжать обход (вне пересечённого
   * квада), или null — следующее ребро принадлежит только кваду
   * (граница сетки), кольцо в эту сторону заканчивается.
   */
  crossFace: number | null;
}

/**
 * Противоположное граничное ребро квада, содержащего `crossFaceIndex`,
 * при шаге из ребра `edgeKeyStr`. Следующий обход продолжается через
 * грань следующего ребра, не принадлежащую только что пересечённому
 * кваду — иначе цикл вырождается в «туда-обратно» внутри одного квада.
 */
function quadStep(table: EdgeTable, edgeKeyStr: string, crossFaceIndex: number): RingStep | null {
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
      // Ребро принадлежит только кваду — тупик, но ребро всё равно часть кольца
      return { nextKey: key, crossFace: nextFace ? nextFace.faceIndex : null };
    }
  }
  return null;
}

/** Ребро-диагональ квада: его две грани — взаимные quadMate */
function isQuadDiagonal(table: EdgeTable, key: string): boolean {
  const edge = table.edges.get(key);
  if (!edge || edge.faces.length !== 2) return false;
  const [first, second] = edge.faces;
  return (
    table.quadMate[first.faceIndex] === second.faceIndex &&
    table.quadMate[second.faceIndex] === first.faceIndex
  );
}

/**
 * Следующее ребро edge loop'а (правило Blender): продолжение через
 * вершину `vertex` из входящего ребра. Возможно только если:
 *  - у вершины ровно 4 инцидентных «настоящих» ребра (диагонали
 *    квадов не считаются; валентность 3/5+ — полюса, особенности —
 *    цикл останавливается);
 *  - оба квада входящего ребра существуют и различны (на
 *    треугольниках и на диагонали квада цикл останавливается).
 * Исходящее ребро — единственное ребро вершины, не принадлежащее
 * этим двум квадам (в решётке — «прямо», напротив входящего).
 * Возвращает null, если продолжение невозможно.
 */
function nextLoopEdge(table: EdgeTable, incomingKey: string, vertex: number): string | null {
  const incoming = table.edges.get(incomingKey);
  if (!incoming) return null;
  if (incoming.faces.length !== 2) return null; // граница сетки
  const quadA = table.quadMate[incoming.faces[0].faceIndex];
  const quadB = table.quadMate[incoming.faces[1].faceIndex];
  if (quadA < 0 || quadB < 0) return null; // треугольники — стоп
  // Диагональ квада: оба треугольника входящего ребра — один и тот же квад
  if (quadA === incoming.faces[1].faceIndex && quadB === incoming.faces[0].faceIndex) return null;

  const quadEdges = new Set<string>();
  for (const face of [incoming.faces[0].faceIndex, quadA, incoming.faces[1].faceIndex, quadB]) {
    for (const key of table.faceEdges[face]) quadEdges.add(key);
  }
  const incident = (table.vertexEdges.get(vertex) ?? []).filter(
    (key) => !isQuadDiagonal(table, key),
  );
  if (incident.length !== 4) return null; // особенность — стоп
  const candidates = incident.filter((key) => key !== incomingKey && !quadEdges.has(key));
  return candidates.length === 1 ? candidates[0] : null;
}

/**
 * Выделяет edge loop — цепочку соприкасающихся рёбер начиная с
 * `startKey` (Alt+клик по ребру). Каждая пара соседних рёбер цепочки
 * имеет общую вершину; через вершины с валентностью 4 цикл идёт
 * «напрямую», на особенностях и границах останавливается. Обход идёт
 * в обе стороны; если цепочка замкнулась в цикл, вторая не обходится.
 */
export function selectEdgeLoop(table: EdgeTable, startKey: string): Set<string> {
  const start = table.edges.get(startKey);
  if (!start) return new Set();
  const result = new Set<string>([startKey]);
  let closed = false;

  for (const endVertex of [start.a, start.b]) {
    let incoming = startKey;
    let vertex = endVertex;
    for (let step = 0; step <= table.edges.size; step++) {
      const next = nextLoopEdge(table, incoming, vertex);
      if (!next) break;
      if (next === startKey) {
        closed = true;
        break;
      }
      if (result.has(next)) break;
      result.add(next);
      const edge = table.edges.get(next);
      if (!edge) break;
      vertex = edge.a === vertex ? edge.b : edge.a;
      incoming = next;
    }
    if (closed) break;
  }
  return result;
}

/**
 * Выделяет кольцо граней (face ring) — полосу соприкасающихся квадов
 * вокруг `faceIndex` (Alt+клик по грани). Строится edge ring от
 * граничного ребра квада (шаг через квад к противоположному ребру),
 * кольцо граней — все грани рёбер этого кольца. Направление задаётся
 * стартовым ребром; по умолчанию детерминированно — ребро квада с
 * наименьшей парой (a, b). На открытых мешах останавливается на
 * границе, на треугольниках вырождается в одиночную грань.
 */
export function selectFaceRing(
  table: EdgeTable,
  faceIndex: number,
  startEdgeKey?: string,
): Set<number> {
  const mate = table.quadMate[faceIndex];
  if (mate < 0) return new Set([faceIndex]);

  // Граничные рёбра квада без диагонали
  const diagonal = new Set(
    table.faceEdges[faceIndex].filter((key) => table.faceEdges[mate].includes(key)),
  );
  const boundary: string[] = [];
  for (const key of [...table.faceEdges[faceIndex], ...table.faceEdges[mate]]) {
    if (!diagonal.has(key) && !boundary.includes(key)) boundary.push(key);
  }

  let start = startEdgeKey ?? null;
  if (!start) {
    let best: MeshEdge | null = null;
    for (const key of boundary) {
      const edge = table.edges.get(key);
      if (!edge) continue;
      if (!best || edge.a < best.a || (edge.a === best.a && edge.b < best.b)) best = edge;
    }
    start = best?.key ?? null;
  }
  const startEdge = start ? table.edges.get(start) : undefined;
  if (!start || !startEdge) return new Set([faceIndex, mate]);

  const ringEdges = new Set<string>([start]);
  // Две стороны кольца: через стартовый квад и через соседний квад ребра
  const directions = [faceIndex];
  const other = startEdge.faces.find(
    (ref) => ref.faceIndex !== faceIndex && ref.faceIndex !== mate,
  );
  if (other) directions.push(other.faceIndex);

  let closed = false;
  for (const crossFace of directions) {
    let currentKey = start;
    let currentCross = crossFace;
    for (let step = 0; step <= table.edges.size; step++) {
      const next = quadStep(table, currentKey, currentCross);
      if (!next) break;
      if (next.nextKey === start) {
        closed = true;
        break;
      }
      if (ringEdges.has(next.nextKey)) break;
      ringEdges.add(next.nextKey);
      if (next.crossFace === null) break; // граница сетки — тупик
      currentKey = next.nextKey;
      currentCross = next.crossFace;
    }
    if (closed) break;
  }

  const faces = new Set<number>();
  for (const key of ringEdges) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    for (const ref of edge.faces) faces.add(ref.faceIndex);
  }
  return faces;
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