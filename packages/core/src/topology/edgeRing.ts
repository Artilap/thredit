import type { EdgeTable } from './edges';

/**
 * Шаг по кольцу рёбер (edge ring): из ребра через смежный квад в
 * противоположное граничное ребро. Квад — пара копланарных
 * треугольников с общей диагональю (см. `EdgeTable.quadMate`).
 */
export interface RingStep {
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
export function quadStep(
  table: EdgeTable,
  edgeKeyStr: string,
  crossFaceIndex: number,
): RingStep | null {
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
export function isQuadDiagonal(table: EdgeTable, key: string): boolean {
  const edge = table.edges.get(key);
  if (!edge || edge.faces.length !== 2) return false;
  const [first, second] = edge.faces;
  return (
    table.quadMate[first.faceIndex] === second.faceIndex &&
    table.quadMate[second.faceIndex] === first.faceIndex
  );
}

/** Настоящая валентность вершины: инцидентные рёбра без диагоналей квадов */
function realValence(table: EdgeTable, vertex: number): number {
  return (table.vertexEdges.get(vertex) ?? [])
    .filter((key) => !isQuadDiagonal(table, key)).length;
}

/** Вершина замкнута: все инцидентные рёбра имеют две грани (нет границы сетки) */
export function isClosedVertex(table: EdgeTable, vertex: number): boolean {
  for (const key of table.vertexEdges.get(vertex) ?? []) {
    const edge = table.edges.get(key);
    if (!edge || edge.faces.length !== 2) return false;
  }
  return true;
}

/**
 * Поворот через квад на «углу» (как у куба): замкнутая вершина,
 * где прямое продолжение через вершину невозможно. По правилу Blender
 * (bmw_EdgeLoopWalker) чистый edge loop на таких вершинах останавливается
 * (валентность ≠ 4); thredit продолжает обход через смежный квад — шаг
 * edge ring к противоположному ребру (`quadStep`). После поворота обход
 * идёт в режиме кольца (crossFace-цепочка), поэтому Alt+клик по ребру
 * куба выделяет кольцо из 4 параллельных рёбер. На границе сетки —
 * останов.
 */
export function quadTurn(
  table: EdgeTable,
  incomingKey: string,
  vertex: number,
  visited: Set<string>,
): RingStep | null {
  const edge = table.edges.get(incomingKey);
  if (!edge || edge.faces.length !== 2) return null;
  if (isQuadDiagonal(table, incomingKey)) return null; // диагональ — не кольцо
  if (!isClosedVertex(table, vertex)) return null;

  // Обе грани ребра — квады; детерминированно: первый непосещённый результат
  for (const ref of edge.faces) {
    const step = quadStep(table, incomingKey, ref.faceIndex);
    if (step && !visited.has(step.nextKey)) return step;
  }
  // Все кандидаты посещены — берём первый доступный (замыкание кольца)
  for (const ref of edge.faces) {
    const step = quadStep(table, incomingKey, ref.faceIndex);
    if (step) return step;
  }
  return null;
}

/**
 * Поворот через квад на вершине валентности 3 (классический «угол» куба).
 * Отличается от `quadTurn` ограничением на валентность: применяется
 * только когда прямое продолжение через вершину невозможно из-за
 * валентности ≠ 4.
 */
export function cornerStep(
  table: EdgeTable,
  incomingKey: string,
  vertex: number,
  visited: Set<string>,
): RingStep | null {
  if (realValence(table, vertex) !== 3) return null;
  return quadTurn(table, incomingKey, vertex, visited);
}
