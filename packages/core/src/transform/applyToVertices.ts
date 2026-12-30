/**
 * Внутренний помощник топологических преобразований: применение функции
 * ко всем физическим копиям затронутых логических вершин.
 *
 * Неиндексированная геометрия хранит несколько копий одной логической
 * вершины (по одной на смежную грань) — копирование всех копий синхронно
 * гарантирует, что соседние грани, разделяющие вершины с выделением,
 * обновятся вместе с выделенными.
 */
import type { EditableMesh } from '../mesh';
import { buildVertexWeldMap, type VertexWeldMap } from '../topology/weldVertices';

/** Чистое преобразование одной вершины */
export type VertexTransform = (x: number, y: number, z: number) => [number, number, number];

/** Weld-карта из аргументов или построенная по positions */
export function resolveWeld(
  mesh: EditableMesh,
  provided: VertexWeldMap | undefined,
): VertexWeldMap {
  return provided ?? buildVertexWeldMap(mesh.positions);
}

/**
 * Возвращает копию positions, в которой все физические копии затронутых
 * логических вершин преобразованы функцией `transform`. Остальные вершины
 * и входной массив не изменяются.
 */
export function transformAffectedCopies(
  mesh: EditableMesh,
  weld: VertexWeldMap,
  affectedVertices: Set<number>,
  transform: VertexTransform,
): Float32Array {
  const positions = new Float32Array(mesh.positions);
  for (const logical of affectedVertices) {
    const copies = weld.copies[logical];
    if (!copies || copies.length === 0) {
      throw new Error(`[thredit] logical vertex ${logical} has no copies`);
    }
    for (const copy of copies) {
      const o = copy * 3;
      const [nx, ny, nz] = transform(positions[o], positions[o + 1], positions[o + 2]);
      positions[o] = nx;
      positions[o + 1] = ny;
      positions[o + 2] = nz;
    }
  }
  return positions;
}

/** Новый EditableMesh с заменённым positions (иммутабельно) */
export function withPositions(mesh: EditableMesh, positions: Float32Array): EditableMesh {
  return {
    id: mesh.id,
    positions,
    colors: mesh.colors,
    uvs: mesh.uvs,
    faceMaterials: new Map(mesh.faceMaterials),
  };
}
