import { describe, expect, it } from 'vitest';
import { createCylinderMesh } from '../src/createPrimitiveMeshes';
import { extractEdges } from '../src/topology/edges';
import { selectEdgeLoop } from '../src/topology/edgeLoop';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

/**
 * Вертикальное кольцо на цилиндре с веерными крышками — для чётных и
 * нечётных чисел сегментов. Нечётные N — регрессия на спаривание клиньев
 * веера крышки (центр получал фантомную валентность, и цикл «затекал»
 * в крышку).
 */
describe('selectEdgeLoop: вертикальное кольцо на цилиндре с крышками', () => {
  it('кольцо из N вертикальных рёбер для N = 3, 5, 7, 9, 16', () => {
    for (const n of [3, 5, 7, 9, 16]) {
      const mesh = createCylinderMesh(0.5, 1, n);
      const weld = buildVertexWeldMap(mesh.positions);
      const table = extractEdges(mesh, weld);
      const pos = (v: number) => logicalPosition(mesh.positions, weld, v);
      const onRim = (p: number[]) => Math.abs(Math.hypot(p[0], p[2]) - 0.5) < 1e-6;
      // Настоящие вертикальные рёбра: оба конца на ободе, не диагонали квадов
      const verticals: string[] = [];
      for (const edge of table.edges.values()) {
        const pa = pos(edge.a);
        const pb = pos(edge.b);
        const isDiagonal =
          edge.faces.length === 2 &&
          table.quadMate[edge.faces[0].faceIndex] === edge.faces[1].faceIndex;
        if (Math.abs(pa[1] - pb[1]) > 0.9 && onRim(pa) && onRim(pb) && !isDiagonal) {
          verticals.push(edge.key);
        }
      }
      expect(verticals.length, `N=${n}: число вертикальных рёбер`).toBe(n);
      const loops = verticals.map((k) => selectEdgeLoop(table, k));
      for (const loop of loops) {
        expect(loop.size, `N=${n}: размер кольца`).toBe(n);
        expect(loop, `N=${n}: кольцо не зависит от стартового ребра`).toEqual(loops[0]);
      }
    }
  });
});
