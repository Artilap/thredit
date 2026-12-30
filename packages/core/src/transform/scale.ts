/**
 * Масштабирование затронутых вершин относительно pivot (чистая функция).
 *
 * newPos = pivot + (oldPos - pivot) * scale — для всех физических копий
 * каждой затронутой логической вершины (через weld-карту).
 */
import * as THREE from 'three';
import type { EditableMesh } from '../mesh';
import type { VertexWeldMap } from '../topology/weldVertices';
import { resolveWeld, transformAffectedCopies, withPositions } from './applyToVertices';

export interface ScaleOptions {
  /** Центр масштабирования (центр gizmo) */
  pivot: [number, number, number];
  /** Множители по осям */
  scale: [number, number, number];
  /** Затронутые логические вершины (индексы по weld-карте) */
  affectedVertices: Set<number>;
  /** Предвычисленная weld-карта (опционально, для горячих путей) */
  weld?: VertexWeldMap;
}

/** Возвращает новый меш, масштабированный относительно pivot; входной не мутируется */
export function scaleMesh(mesh: EditableMesh, options: ScaleOptions): EditableMesh {
  const weld = resolveWeld(mesh, options.weld);
  const [px, py, pz] = options.pivot;
  const [sx, sy, sz] = options.scale;
  const positions = transformAffectedCopies(
    mesh,
    weld,
    options.affectedVertices,
    (x, y, z) => [px + (x - px) * sx, py + (y - py) * sy, pz + (z - pz) * sz],
  );
  return withPositions(mesh, positions);
}

/** Ортонормированный базис для scaleMeshBasis (оси в мировых координатах) */
export interface ScaleBasis {
  x: [number, number, number];
  y: [number, number, number];
  z: [number, number, number];
}

export interface ScaleBasisOptions {
  /** Центр масштабирования (центр gizmo) */
  pivot: [number, number, number];
  /** Базис (по умолчанию — мировые оси; для локальной ориентации gizmo) */
  axes?: ScaleBasis;
  /** Множители по осям базиса */
  scale: [number, number, number];
  /** Затронутые логические вершины (индексы по weld-карте) */
  affectedVertices: Set<number>;
  /** Предвычисленная weld-карта (опционально, для горячих путей) */
  weld?: VertexWeldMap;
}

const basisMatrix = new THREE.Matrix4();
const scaleMatrix = new THREE.Matrix4();
const composite = new THREE.Matrix4();
const pivotVec = new THREE.Vector3();
const vec = new THREE.Vector3();

/**
 * Масштабирование в произвольном ортонормированном базисе: каждая вершина
 * относительно pivot преобразуется композитной матрицей M = B·S·B⁻¹
 * (масштаб по осям базиса, эквивалент поворота-масштаба-обратного поворота).
 * Чистая функция: входной меш не мутируется.
 */
export function scaleMeshBasis(mesh: EditableMesh, options: ScaleBasisOptions): EditableMesh {
  const weld = resolveWeld(mesh, options.weld);
  const axes = options.axes ?? { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  basisMatrix.makeBasis(
    vec.set(...axes.x).normalize().clone(),
    vec.set(...axes.y).normalize().clone(),
    vec.set(...axes.z).normalize().clone(),
  );
  scaleMatrix.makeScale(options.scale[0], options.scale[1], options.scale[2]);
  composite.copy(basisMatrix).multiply(scaleMatrix).multiply(basisMatrix.clone().invert());
  pivotVec.set(options.pivot[0], options.pivot[1], options.pivot[2]);

  const positions = transformAffectedCopies(mesh, weld, options.affectedVertices, (x, y, z) => {
    vec.set(x - pivotVec.x, y - pivotVec.y, z - pivotVec.z).applyMatrix4(composite);
    return [pivotVec.x + vec.x, pivotVec.y + vec.y, pivotVec.z + vec.z];
  });
  return withPositions(mesh, positions);
}
