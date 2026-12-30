/**
 * Вычисление центра (pivot) и локальных осей выделения.
 *
 * Центр — среднее положение затронутых логических вершин (грани, рёбра
 * и вершины объединяются; повторяющиеся логические вершины не учитываются
 * дважды). Локальные оси (orientation === 'local'):
 *  - грани: Z — усреднённая нормаль, X — касательная по первому ребру;
 *  - рёбра: Z — усреднённое направление ребра, X — проекция нормали
 *    первой смежной грани;
 *  - только вершины: локальной ориентации нет (global).
 */
import type { EditableMesh, SelectionState } from '../mesh';
import { extractEdges, type EdgeTable } from '../topology/edges';
import { faceNormal } from '../topology/fanCap';
import {
  buildVertexWeldMap,
  logicalPosition,
  type VertexWeldMap,
} from '../topology/weldVertices';
import { collectAffectedVertices } from './affectedVertices';

export type Vec3 = [number, number, number];

export interface LocalAxes {
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

export interface PivotResult {
  center: Vec3;
  orientation: 'global' | 'local';
  /** Оси локальной ориентации; отсутствует при orientation === 'global' */
  localAxes?: LocalAxes;
}

/** Предвычисленные структуры (переиспользование между операциями) */
export interface PivotDependencies {
  weld?: VertexWeldMap;
  table?: EdgeTable;
}

const EPS = 1e-9;

function normalize(v: Vec3): Vec3 | null {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < EPS) return null;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Любое направление, перпендикулярное z (для вырожденных касательных) */
function arbitraryPerpendicular(z: Vec3): Vec3 {
  const helper: Vec3 = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return cross(z, helper);
}

/** Строит ортонормальные оси по направлению Z и черновому X */
function axesFromZ(z: Vec3, xCandidate: Vec3): LocalAxes {
  const projection = subtract(xCandidate, [
    z[0] * dot(xCandidate, z),
    z[1] * dot(xCandidate, z),
    z[2] * dot(xCandidate, z),
  ]);
  const x = normalize(projection) ?? arbitraryPerpendicular(z);
  const y = cross(z, x);
  return { x, y, z };
}

function normalizedFaceNormal(mesh: EditableMesh, face: number): Vec3 | null {
  return normalize(faceNormal(mesh.positions, face));
}

/** Усреднённая нормаль выделенных граней (нормализованная) */
function averageFaceNormals(mesh: EditableMesh, faces: Set<number>): Vec3 | null {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const face of faces) {
    const n = normalizedFaceNormal(mesh, face);
    if (!n) continue;
    sx += n[0];
    sy += n[1];
    sz += n[2];
  }
  return normalize([sx, sy, sz]);
}

/** Усреднённое направление выделенных рёбер (нормализованное) */
function averageEdgeDirections(
  mesh: EditableMesh,
  edgeKeys: Set<string>,
  table: EdgeTable,
  weld: VertexWeldMap,
): Vec3 | null {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const key of edgeKeys) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    const a = logicalPosition(mesh.positions, weld, edge.a);
    const b = logicalPosition(mesh.positions, weld, edge.b);
    const dir = normalize(subtract(b, a));
    if (!dir) continue;
    sx += dir[0];
    sy += dir[1];
    sz += dir[2];
  }
  return normalize([sx, sy, sz]);
}

function computeLocalAxes(
  mesh: EditableMesh,
  selection: SelectionState,
  table: EdgeTable,
  weld: VertexWeldMap,
): LocalAxes | null {
  if (selection.selectedFaces.size > 0) {
    const z = averageFaceNormals(mesh, selection.selectedFaces);
    if (!z) return null;
    // Касательная — направление первого ребра первой выделенной грани
    const firstFace = selection.selectedFaces.values().next().value;
    if (firstFace === undefined) return null;
    const verts = table.faceVertices[firstFace];
    const a = logicalPosition(mesh.positions, weld, verts[0]);
    const b = logicalPosition(mesh.positions, weld, verts[1]);
    return axesFromZ(z, subtract(b, a));
  }
  if (selection.selectedEdges.size > 0) {
    const z = averageEdgeDirections(mesh, selection.selectedEdges, table, weld);
    if (!z) return null;
    // Перпендикуляр — нормаль первой смежной грани первого ребра
    const firstKey = selection.selectedEdges.values().next().value;
    if (firstKey === undefined) return null;
    const edge = table.edges.get(firstKey);
    let candidate = arbitraryPerpendicular(z);
    const faceRef = edge?.faces[0];
    if (faceRef) {
      const n = normalizedFaceNormal(mesh, faceRef.faceIndex);
      if (n) candidate = n;
    }
    return axesFromZ(z, candidate);
  }
  // Только вершины — выделенного направления нет, локальная ориентация = global
  return null;
}

/**
 * Центр и ориентация gizmo для выделения. Возвращает null, если выделение
 * пустое. Чистая функция: при отсутствии переданных weld/table строит их
 * (переиспользуйте зависимости в горячих путях — пикинг, drag).
 */
export function computePivot(
  mesh: EditableMesh,
  selection: SelectionState,
  deps: PivotDependencies = {},
): PivotResult | null {
  const weld = deps.weld ?? buildVertexWeldMap(mesh.positions);
  const table = deps.table ?? extractEdges(mesh, weld);
  const affected = collectAffectedVertices(selection, table, weld);
  if (affected.size === 0) return null;

  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const v of affected) {
    const [x, y, z] = logicalPosition(mesh.positions, weld, v);
    cx += x;
    cy += y;
    cz += z;
  }
  const center: Vec3 = [cx / affected.size, cy / affected.size, cz / affected.size];

  const localAxes = computeLocalAxes(mesh, selection, table, weld);
  if (localAxes) {
    return { center, orientation: 'local', localAxes };
  }
  return { center, orientation: 'global' };
}
