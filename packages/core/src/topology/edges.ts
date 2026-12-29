import type { EditableMesh } from '../mesh';
import { buildVertexWeldMap, type VertexWeldMap } from './weldVertices';

/** Ключ ребра по двум логическим вершинам, отсортированным по возрастанию */
export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/** Ссылка на грань, содержащую ребро */
export interface EdgeFaceRef {
  faceIndex: number;
  /** Копия вершины A ребра в этой грани */
  copyA: number;
  /** Копия вершины B ребра в этой грани */
  copyB: number;
  /** Копия противолежащей вершины грани */
  copyOpposite: number;
}

/** Уникальное ребро сетки по логическим вершинам */
export interface MeshEdge {
  key: string;
  a: number;
  b: number;
  /** Смежные грани (1 — граница сетки или диагональ квада, 2 — внутреннее) */
  faces: EdgeFaceRef[];
}

/**
 * Таблица рёбер неиндексированной сетки. Строится один раз на mesh
 * и переиспользуется пикингом, циклами и последующими этапами.
 */
export interface EdgeTable {
  edges: Map<string, MeshEdge>;
  /** faceIndex → ключи трёх рёбер грани */
  faceEdges: string[][];
  /** faceIndex → логические вершины грани (тройка) */
  faceVertices: number[][];
  /** Логическая вершина → ключи инцидентных рёбер */
  vertexEdges: Map<number, string[]>;
  /**
   * faceIndex → смежная половина того же квада (копланарный близнец,
   * общая диагональ) или -1, если квад не обнаружен.
   */
  quadMate: Int32Array;
}

/** Порог копланарности нормалей двух треугольников одного квада */
const COPLANAR_EPSILON = 1e-5;

function faceNormal(positions: Float32Array, faceIndex: number): [number, number, number] {
  const o = faceIndex * 3;
  const ux = positions[(o + 1) * 3] - positions[o * 3];
  const uy = positions[(o + 1) * 3 + 1] - positions[o * 3 + 1];
  const uz = positions[(o + 1) * 3 + 2] - positions[o * 3 + 2];
  const vx = positions[(o + 2) * 3] - positions[o * 3];
  const vy = positions[(o + 2) * 3 + 1] - positions[o * 3 + 1];
  const vz = positions[(o + 2) * 3 + 2] - positions[o * 3 + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function normalsCoplanar(a: [number, number, number], b: [number, number, number]): boolean {
  const la = Math.hypot(a[0], a[1], a[2]);
  const lb = Math.hypot(b[0], b[1], b[2]);
  if (la === 0 || lb === 0) return false;
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
  return dot > 1 - COPLANAR_EPSILON;
}

/**
 * Извлекает уникальные рёбра из триангулированной неиндексированной сетки.
 * Weld-карта может быть передана явно (переиспользование между операциями).
 */
export function extractEdges(
  mesh: EditableMesh,
  weld: VertexWeldMap = buildVertexWeldMap(mesh.positions),
): EdgeTable {
  const copyCount = mesh.positions.length / 3;
  if (copyCount % 3 !== 0) {
    throw new Error('[thredit] positions length must be a multiple of 9 (3 vertices per face)');
  }
  const faceCount = copyCount / 3;
  const edges = new Map<string, MeshEdge>();
  const faceEdges: string[][] = [];
  const faceVertices: number[][] = [];
  const vertexEdges = new Map<number, string[]>();

  for (let face = 0; face < faceCount; face++) {
    const copyA = face * 3;
    const copyB = face * 3 + 1;
    const copyC = face * 3 + 2;
    const copies = [copyA, copyB, copyC];
    const logical = [weld.logicalIndices[copyA], weld.logicalIndices[copyB], weld.logicalIndices[copyC]];
    faceVertices.push(logical);

    const keys: string[] = [];
    for (let i = 0; i < 3; i++) {
      const a = logical[i];
      const b = logical[(i + 1) % 3];
      const key = edgeKey(a, b);
      let edge = edges.get(key);
      if (!edge) {
        edge = { key, a: Math.min(a, b), b: Math.max(a, b), faces: [] };
        edges.set(key, edge);
      }
      edge.faces.push({
        faceIndex: face,
        copyA: copies[i],
        copyB: copies[(i + 1) % 3],
        copyOpposite: copies[(i + 2) % 3],
      });
      keys.push(key);
    }
    faceEdges.push(keys);
  }

  for (const edge of edges.values()) {
    for (const v of [edge.a, edge.b]) {
      let list = vertexEdges.get(v);
      if (!list) {
        list = [];
        vertexEdges.set(v, list);
      }
      list.push(edge.key);
    }
  }

  // Сопоставление копланарных половин квада (мьютуальное).
  // Приоритет — соседние в буфере грани (2q, 2q+1): встроенные геометрии
  // three.js триангулируют квад именно в пару последовательных
  // треугольников с общей диагональю. Оставшиеся грани (после
  // топологических операций) сопоставляются жадно по общему ребру.
  const quadMate = new Int32Array(faceCount).fill(-1);
  const sharesEdge = (f: number, g: number) =>
    faceEdges[f].some((key) => faceEdges[g].includes(key));

  for (let face = 0; face + 1 < faceCount; face += 2) {
    const other = face + 1;
    if (!sharesEdge(face, other)) continue;
    if (!normalsCoplanar(faceNormal(mesh.positions, face), faceNormal(mesh.positions, other))) {
      continue;
    }
    quadMate[face] = other;
    quadMate[other] = face;
  }

  for (let face = 0; face < faceCount; face++) {
    if (quadMate[face] !== -1) continue;
    const normal = faceNormal(mesh.positions, face);
    for (const key of faceEdges[face]) {
      const edge = edges.get(key);
      if (!edge) continue;
      const other = edge.faces.find((ref) => ref.faceIndex !== face);
      if (!other || quadMate[other.faceIndex] !== -1) continue;
      if (!normalsCoplanar(normal, faceNormal(mesh.positions, other.faceIndex))) continue;
      quadMate[face] = other.faceIndex;
      quadMate[other.faceIndex] = face;
      break;
    }
  }

  return { edges, faceEdges, faceVertices, vertexEdges, quadMate };
}