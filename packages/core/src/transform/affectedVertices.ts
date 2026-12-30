/**
 * Множество логических вершин, затронутых выделением.
 *
 * В неиндексированной геометрии преобразование применяется ко всем
 * физическим копиям каждой затронутой логической вершины (через weld-карту),
 * поэтому достаточно собрать уникальные логические индексы — объединение
 * вершин выделенных граней, концов выделенных рёбер и выделенных вершин.
 */
import type { SelectionState } from '../mesh';
import type { EdgeTable } from '../topology/edges';
import type { VertexWeldMap } from '../topology/weldVertices';

/**
 * Собирает затронутые логические вершины выделения (объединение всех типов).
 * Чистая функция, не мутирует входные данные.
 */
export function collectAffectedVertices(
  selection: SelectionState,
  table: EdgeTable,
  weld: VertexWeldMap,
): Set<number> {
  const affected = new Set<number>();

  for (const face of selection.selectedFaces) {
    const verts = table.faceVertices[face];
    if (!verts) {
      throw new Error(`[thredit] face ${face} is out of range`);
    }
    for (const v of verts) affected.add(v);
  }

  for (const key of selection.selectedEdges) {
    const edge = table.edges.get(key);
    if (!edge) {
      throw new Error(`[thredit] unknown edge key: ${key}`);
    }
    affected.add(edge.a);
    affected.add(edge.b);
  }

  for (const v of selection.selectedVertices) {
    if (v < 0 || v >= weld.logicalCount) {
      throw new Error(`[thredit] logical vertex ${v} is out of range`);
    }
    affected.add(v);
  }

  return affected;
}
