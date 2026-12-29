import { isPlanarFanPole, type EdgeTable, type MeshEdge } from './edges';
import { cornerStep, isClosedVertex, isQuadDiagonal, quadStep, quadTurn, type RingStep } from './edgeRing';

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
 * Тупик-полюс: ребро `nextKey` продолжается из вершины `vertex` в
 * замкнутую вершину-полюс (например, центр веерной крышки цилиндра —
 * артефакт триангуляции n-угольника), из которой продолжение
 * невозможно ни правилом Blender, ни поворотом через квад. Такая
 * вершина замкнута (без границы сетки), но имеет валентность 5+
 * из-за спиц веера. Граница сетки не считается полюсом: у неё есть
 * граничные рёбра (isClosedVertex = false) и цикл обязан просто
 * остановиться. Возвращает вершину-полюс или null.
 */
function poleDeadEnd(
  table: EdgeTable,
  nextKey: string,
  vertex: number,
  visited: Set<string>,
): number | null {
  const edge = table.edges.get(nextKey);
  if (!edge) return null;
  const far = edge.a === vertex ? edge.b : edge.a;
  if (nextLoopEdge(table, nextKey, far) !== null) return null;
  if (cornerStep(table, nextKey, far, visited) !== null) return null;
  return isClosedVertex(table, far) ? far : null;
}

/**
 * Выделяет edge loop — цепочку соприкасающихся рёбер начиная с
 * `startKey` (Alt+клик по ребру). Приоритет — правило Blender:
 * через вершины с валентностью 4 цикл идёт «напрямую»; на границах
 * сетки и полюсах (валентность ≠ 4) останавливается. Исключения:
 *  - замкнутые углы валентности 3 (куб): обход продолжается через
 *    квад (`cornerStep`) и дальше в режиме кольца, так что на кубе
 *    выделяется кольцо из 4 параллельных рёбер;
 *  - прямое продолжение ведёт в тупик-полюс с ПЛОСКИМ веером
 *    (`poleDeadEnd` + `isPlanarFanPole` — крышка цилиндра): вместо
 *    захода в тупик выполняется поворот через квад (`quadTurn`) —
 *    Alt+клик по вертикальному ребру цилиндра с крышками выделяет
 *    кольцо из всех вертикальных рёбер, как в Blender с n-gon
 *    крышкой, независимо от чётности спаривания веера.
 * Кривой веер (полюс сферы, апекс конуса) тупиком-крышкой не
 * считается: цикл включает спицу и останавливается на полюсе —
 * Alt+клик по вертикальному ребру сферы выделяет меридиан «от
 * полюса до полюса» без рёбер соседних колонок.
 * Обход идёт в обе стороны; если цепочка замкнулась в цикл, вторая
 * не обходится.
 */
export function selectEdgeLoop(table: EdgeTable, startKey: string): Set<string> {
  const start = table.edges.get(startKey);
  if (!start) return new Set();
  const result = new Set<string>([startKey]);
  let closed = false;

  for (const endVertex of [start.a, start.b]) {
    let incoming = startKey;
    let vertex = endVertex;
    /** Грань для quadStep; null — режим «через вершину» (правило Blender) */
    let ringFace: number | null = null;
    for (let step = 0; step <= table.edges.size; step++) {
      let next: string | null = null;
      let deadEnd = false;
      if (ringFace === null) {
        next = nextLoopEdge(table, incoming, vertex);
        const pole = next !== null ? poleDeadEnd(table, next, vertex, result) : null;
        if (pole !== null && isPlanarFanPole(table, pole)) {
          // Тупик — плоская крышка (цилиндр): поворачиваем через квад
          const turn = quadTurn(table, incoming, vertex, result);
          if (turn) {
            next = turn.nextKey;
            ringFace = turn.crossFace;
            deadEnd = turn.crossFace === null;
          }
        }
        // Иначе (кривой веер: полюс сферы, апекс конуса) next — спица:
        // цикл включает её и останавливается на полюсе
        if (next === null) {
          const turn = cornerStep(table, incoming, vertex, result);
          if (turn) {
            next = turn.nextKey;
            ringFace = turn.crossFace;
            deadEnd = turn.crossFace === null;
          }
        }
      } else {
        const ring = quadStep(table, incoming, ringFace);
        if (ring) {
          next = ring.nextKey;
          ringFace = ring.crossFace;
          deadEnd = ring.crossFace === null;
        }
      }
      if (next === null) break;
      if (next === startKey) {
        closed = true;
        break;
      }
      if (result.has(next)) break;
      result.add(next);
      if (deadEnd) break; // ребро принадлежит только кваду — граница сетки
      const edge = table.edges.get(next);
      if (!edge) break;
      if (ringFace === null) vertex = edge.a === vertex ? edge.b : edge.a;
      incoming = next;
    }
    if (closed) break;
  }
  return result;
}

/**
 * Граничные рёбра квада (грань + её quadMate) без общей диагонали —
 * 4 ребра для квада, 3 для одинокого треугольника (mate < 0).
 * Используется для выбора направления кольца граней по месту клика.
 */
export function quadBoundaryEdges(table: EdgeTable, faceIndex: number): string[] {
  const mate = table.quadMate[faceIndex];
  const own = table.faceEdges[faceIndex];
  if (mate < 0) return [...own];
  const diagonal = new Set(own.filter((key) => table.faceEdges[mate].includes(key)));
  const boundary: string[] = [];
  for (const key of [...own, ...table.faceEdges[mate]]) {
    if (!diagonal.has(key) && !boundary.includes(key)) boundary.push(key);
  }
  return boundary;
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

  const boundary = quadBoundaryEdges(table, faceIndex);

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