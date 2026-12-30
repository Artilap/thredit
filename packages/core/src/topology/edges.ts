import type { EditableMesh } from '../mesh';
import { buildVertexWeldMap, type VertexWeldMap } from './weldVertices';
import {
  createFanCenterDetector,
  faceNormal,
  normalsCoplanar,
} from './fanCap';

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
  /** Исходные координаты копий вершин (3 float на копию) — для геометрических проверок обхода */
  positions: Float32Array;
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
  //
  // Исключение — «клинья веера» (fan wedges): триангуляция n-угольной
  // крышки цилиндра/конуса. Спаривание соседних клиньев порождает
  // вырожденные квады (угол 360°/n при центре крышки) и зависящие от
  // чётности артефакты: центр получает фантомную валентность, и циклы
  // рёбер «затекают» в крышку. Поэтому такие пары квадами не считаются —
  // n-угольная крышка остаётся набором треугольников (как в Blender).
  const quadMate = new Int32Array(faceCount).fill(-1);

  /** Косинус порогового угла WEDGE_MAX_ANGLE (150°) */
  const WEDGE_COS = Math.cos((150 * Math.PI) / 180);
  const P = mesh.positions;
  /**
   * Детектор центра «веера» (fan center) — центра триангуляции n-угольной
   * плоской крышки. Алгоритм (копланарность + «мостиковый цикл» соседей)
   * вынесен в fanCap.ts и переиспользуется расширением выделения торца.
   * Рёбра-спицы центра веера никогда не спариваются в квады.
   */
  const isFanCenter = createFanCenterDetector({
    edges,
    vertexEdges,
    faceVertices,
    positions: mesh.positions,
  });
  /**
   * Является ли общее ребро граней f и g спицей веера, а не диагональю
   * квада: один из его концов — центр веера (см. `isFanCenter`), либо у
   * конца ребра угол между граничными рёбрами пары ≥ 150° (клин узкий,
   * настоящий квад таким углом при диагонали не обладает — у тонких
   * вытянутых квадов большие углы не при диагонали, а при короткой
   * стороне).
   */
  const isFanWedge = (f: number, g: number, sharedKey?: string): boolean => {
    const key = sharedKey ?? faceEdges[f].find((k) => faceEdges[g].includes(k));
    if (!key) return false;
    const shared = edges.get(key);
    if (!shared) return false;
    if (isFanCenter(shared.a) || isFanCenter(shared.b)) return true;
    const refF = shared.faces.find((ref) => ref.faceIndex === f);
    const refG = shared.faces.find((ref) => ref.faceIndex === g);
    if (!refF || !refG) return false;
    // Косинус угла в конце ребра (копия p) между направлениями
    // p→u и p→v по копиям вершин в соответствующих гранях
    const cosAt = (p: number, u: number, v: number): number => {
      const ux = P[u * 3] - P[p * 3];
      const uy = P[u * 3 + 1] - P[p * 3 + 1];
      const uz = P[u * 3 + 2] - P[p * 3 + 2];
      const vx = P[v * 3] - P[p * 3];
      const vy = P[v * 3 + 1] - P[p * 3 + 1];
      const vz = P[v * 3 + 2] - P[p * 3 + 2];
      const lu = Math.hypot(ux, uy, uz);
      const lv = Math.hypot(vx, vy, vz);
      if (lu === 0 || lv === 0) return 1;
      return (ux * vx + uy * vy + uz * vz) / (lu * lv);
    };
    const endA = cosAt(refF.copyA, refF.copyOpposite, refG.copyOpposite);
    if (endA <= WEDGE_COS) return true;
    return cosAt(refF.copyB, refF.copyOpposite, refG.copyOpposite) <= WEDGE_COS;
  };

  for (let face = 0; face + 1 < faceCount; face += 2) {
    const other = face + 1;
    const sharedKey = faceEdges[face].find((k) => faceEdges[other].includes(k));
    if (sharedKey === undefined) continue;
    if (isFanWedge(face, other, sharedKey)) continue;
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
      if (isFanWedge(face, other.faceIndex, key)) continue;
      if (!normalsCoplanar(normal, faceNormal(mesh.positions, other.faceIndex))) continue;
      quadMate[face] = other.faceIndex;
      quadMate[other.faceIndex] = face;
      break;
    }
  }

  return { edges, faceEdges, faceVertices, vertexEdges, quadMate, positions: mesh.positions };
}

/**
 * Плоский веер-полюс: все грани вокруг вершины взаимно копланарны —
 * плоская крышка цилиндра (триангуляция n-угольника). Кривой веер
 * (полюс сферы, апекс конуса) не планарен: нормали смежных веерных
 * треугольников различаются на угол ~360°/N. Используется при обходе
 * edge loop для решения, выполнять ли у тупик-полюса поворот через квад:
 * для плоской крышки — да (эмуляция n-gon cap из Blender), для кривого
 * полюса — нет (цикл останавливается на полюсе).
 */
export function isPlanarFanPole(table: EdgeTable, vertex: number): boolean {
  const faces = new Set<number>();
  for (const key of table.vertexEdges.get(vertex) ?? []) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    for (const ref of edge.faces) faces.add(ref.faceIndex);
  }
  let reference: [number, number, number] | null = null;
  for (const face of faces) {
    const normal = faceNormal(table.positions, face);
    if (reference === null) {
      reference = normal;
      continue;
    }
    if (!normalsCoplanar(reference, normal)) return false;
  }
  return true;
}