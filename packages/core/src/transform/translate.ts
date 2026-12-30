/**
 * Перемещение затронутых вершин на дельту (чистая функция).
 *
 * newPos = oldPos + delta для всех физических копий каждой затронутой
 * логической вершины (через weld-карту) — соседние грани с общими
 * вершинами обновляются синхронно.
 */
import type { EditableMesh } from '../mesh';
import type { VertexWeldMap } from '../topology/weldVertices';
import { resolveWeld, transformAffectedCopies, withPositions } from './applyToVertices';

export interface TranslateOptions {
  /** Сдвиг по мировым осям */
  delta: [number, number, number];
  /** Затронутые логические вершины (индексы по weld-карте) */
  affectedVertices: Set<number>;
  /** Предвычисленная weld-карта (опционально, для горячих путей) */
  weld?: VertexWeldMap;
}

/** Возвращает новый меш, сдвинутый на delta; входной меш не мутируется */
export function translateMesh(mesh: EditableMesh, options: TranslateOptions): EditableMesh {
  const weld = resolveWeld(mesh, options.weld);
  const [dx, dy, dz] = options.delta;
  const positions = transformAffectedCopies(
    mesh,
    weld,
    options.affectedVertices,
    (x, y, z) => [x + dx, y + dy, z + dz],
  );
  return withPositions(mesh, positions);
}
