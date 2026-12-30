/**
 * Поворот затронутых вершин вокруг оси относительно pivot (чистая функция).
 *
 * newPos = pivot + R * (oldPos - pivot), R — кватернион поворота вокруг
 * нормализованной оси на угол (радианы). Используется THREE.Quaternion
 * (three — зависимость core); матрица поворота строится один раз.
 */
import * as THREE from 'three';
import type { EditableMesh } from '../mesh';
import type { VertexWeldMap } from '../topology/weldVertices';
import { resolveWeld, transformAffectedCopies, withPositions } from './applyToVertices';

export interface RotateOptions {
  /** Центр вращения (центр gizmo) */
  pivot: [number, number, number];
  /** Ось вращения (нормализуется внутри; ненулевая) */
  axis: [number, number, number];
  /** Угол в радианах */
  angle: number;
  /** Затронутые логические вершины (индексы по weld-карте) */
  affectedVertices: Set<number>;
  /** Предвычисленная weld-карта (опционально, для горячих путей) */
  weld?: VertexWeldMap;
}

const EPS = 1e-9;
const pivotVec = new THREE.Vector3();
const quat = new THREE.Quaternion();
const vec = new THREE.Vector3();

/** Возвращает новый меш, повёрнутый вокруг оси; входной меш не мутируется */
export function rotateMesh(mesh: EditableMesh, options: RotateOptions): EditableMesh {
  const axisLen = Math.hypot(
    options.axis[0],
    options.axis[1],
    options.axis[2],
  );
  if (axisLen < EPS) {
    throw new Error('[thredit] rotateMesh: axis must be non-zero');
  }
  const weld = resolveWeld(mesh, options.weld);
  pivotVec.set(options.pivot[0], options.pivot[1], options.pivot[2]);
  quat.setFromAxisAngle(
    vec.set(options.axis[0] / axisLen, options.axis[1] / axisLen, options.axis[2] / axisLen),
    options.angle,
  );

  const positions = transformAffectedCopies(mesh, weld, options.affectedVertices, (x, y, z) => {
    vec.set(x - pivotVec.x, y - pivotVec.y, z - pivotVec.z).applyQuaternion(quat);
    return [pivotVec.x + vec.x, pivotVec.y + vec.y, pivotVec.z + vec.z];
  });
  return withPositions(mesh, positions);
}
