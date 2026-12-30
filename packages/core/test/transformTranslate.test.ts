import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh, SelectionState } from '../src/mesh';
import { extractEdges, type EdgeTable } from '../src/topology/edges';
import { buildVertexWeldMap, type VertexWeldMap } from '../src/topology/weldVertices';
import { collectAffectedVertices } from '../src/transform/affectedVertices';
import { translateMesh } from '../src/transform/translate';

const EPS = 1e-6;

function setup(mesh: EditableMesh = createCubeMesh(1)) {
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

function emptySelection(): SelectionState {
  return {
    mode: 'face',
    selectedFaces: new Set(),
    selectedEdges: new Set(),
    selectedVertices: new Set(),
  };
}

/** Все логические вершины, имеющие копии в верхней крышке куба (y ≈ +0.5) */
function topLogicalVertices(mesh: EditableMesh, weld: VertexWeldMap): Set<number> {
  const top = new Set<number>();
  for (let copy = 0; copy < mesh.positions.length / 3; copy++) {
    if (Math.abs(mesh.positions[copy * 3 + 1] - 0.5) < EPS) {
      top.add(weld.logicalIndices[copy]);
    }
  }
  return top;
}

/** Логические вершины граней, целиком лежащих в верхней крышке (верхний квад) */
function selectTopFaces(mesh: EditableMesh, table: EdgeTable, weld: VertexWeldMap): Set<number> {
  const selection = emptySelection();
  const faceCount = mesh.positions.length / 9;
  for (let face = 0; face < faceCount; face++) {
    const topOnly = table.faceVertices[face].every((logical) => {
      const copy = weld.copies[logical][0];
      return Math.abs(mesh.positions[copy * 3 + 1] - 0.5) < EPS;
    });
    if (topOnly) selection.selectedFaces.add(face);
  }
  return selection.selectedFaces;
}

describe('translateMesh', () => {
  it('сдвигает верхнюю грань куба на (0,1,0), остальные вершины не изменены', () => {
    const { mesh, weld, table } = setup();
    const selectedFaces = selectTopFaces(mesh, table, weld);
    expect(selectedFaces.size).toBe(2); // верхний квад = 2 треугольника

    const selection = emptySelection();
    selection.selectedFaces = selectedFaces;
    const affected = collectAffectedVertices(selection, table, weld);
    expect(affected).toEqual(topLogicalVertices(mesh, weld));
    expect(affected.size).toBe(4); // 4 логические вершины крышки

    const before = new Float32Array(mesh.positions);
    const moved = translateMesh(mesh, { delta: [0, 1, 0], affectedVertices: affected, weld });

    expect(moved).not.toBe(mesh);
    expect(moved.positions).not.toBe(mesh.positions);

    // Все копии затронутых логических вершин сдвинуты ровно на (0,1,0)
    for (const logical of affected) {
      for (const copy of weld.copies[logical]) {
        const o = copy * 3;
        expect(moved.positions[o]).toBeCloseTo(before[o], 6);
        expect(moved.positions[o + 1]).toBeCloseTo(before[o + 1] + 1, 6);
        expect(moved.positions[o + 2]).toBeCloseTo(before[o + 2], 6);
      }
    }
    // Копии незатронутых вершин не изменены
    for (let logical = 0; logical < weld.logicalCount; logical++) {
      if (affected.has(logical)) continue;
      for (const copy of weld.copies[logical]) {
        const o = copy * 3;
        expect(moved.positions[o]).toBe(before[o]);
        expect(moved.positions[o + 1]).toBe(before[o + 1]);
        expect(moved.positions[o + 2]).toBe(before[o + 2]);
      }
    }
  });

  it('входной меш не мутируется', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const before = new Float32Array(mesh.positions);
    translateMesh(mesh, { delta: [1, 2, 3], affectedVertices: affected, weld });
    expect(mesh.positions).toEqual(before);
    expect(mesh.faceMaterials).toBe(mesh.faceMaterials);
  });

  it('общая вершина двух граней сдвинута синхронно во всех копиях', () => {
    const { mesh, weld, table } = setup();
    // Одиночная грань: её вершины общие со смежными гранями
    const selection = emptySelection();
    selection.selectedFaces.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const moved = translateMesh(mesh, {
      delta: [0.25, -0.5, 0.125],
      affectedVertices: affected,
      weld,
    });

    // Все физические копии каждой затронутой логической вершины совпадают
    const reweld = buildVertexWeldMap(moved.positions);
    expect(reweld.logicalCount).toBe(weld.logicalCount);
    for (const logical of affected) {
      const copies = reweld.copies[logical];
      const o0 = copies[0] * 3;
      for (const copy of copies) {
        const o = copy * 3;
        expect(moved.positions[o]).toBeCloseTo(moved.positions[o0], 6);
        expect(moved.positions[o + 1]).toBeCloseTo(moved.positions[o0 + 1], 6);
        expect(moved.positions[o + 2]).toBeCloseTo(moved.positions[o0 + 2], 6);
      }
    }
    // Дельта применена точно к первой копии
    expect(moved.positions[0]).toBeCloseTo(mesh.positions[0] + 0.25, 6);
    expect(moved.positions[1]).toBeCloseTo(mesh.positions[1] - 0.5, 6);
    expect(moved.positions[2]).toBeCloseTo(mesh.positions[2] + 0.125, 6);
  });

  it('нулевая дельта возвращает равные позиции (новый массив)', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const moved = translateMesh(mesh, { delta: [0, 0, 0], affectedVertices: affected, weld });
    expect(moved.positions).not.toBe(mesh.positions);
    expect(moved.positions).toEqual(mesh.positions);
  });
});
