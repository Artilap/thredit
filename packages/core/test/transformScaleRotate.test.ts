import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh, SelectionState } from '../src/mesh';
import { extractEdges } from '../src/topology/edges';
import { buildVertexWeldMap, type VertexWeldMap } from '../src/topology/weldVertices';
import { collectAffectedVertices } from '../src/transform/affectedVertices';
import { computePivot } from '../src/transform/pivot';
import { rotateMesh } from '../src/transform/rotate';
import { scaleMesh, scaleMeshBasis } from '../src/transform/scale';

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

/** Логические вершины граней, целиком лежащих в верхней крышке куба (y ≈ +0.5) */
function selectTopQuad(mesh: EditableMesh) {
  const { weld, table } = setup(mesh);
  const selection = emptySelection();
  const faceCount = mesh.positions.length / 9;
  for (let face = 0; face < faceCount; face++) {
    const topOnly = table.faceVertices[face].every((logical) => {
      const copy = weld.copies[logical][0];
      return Math.abs(mesh.positions[copy * 3 + 1] - 0.5) < EPS;
    });
    if (topOnly) selection.selectedFaces.add(face);
  }
  return { selection, weld, table };
}

/** Координаты первой физической копии логической вершины */
function copyOf(mesh: EditableMesh, weld: VertexWeldMap, logical: number): [number, number, number] {
  const copy = weld.copies[logical][0];
  return [mesh.positions[copy * 3], mesh.positions[copy * 3 + 1], mesh.positions[copy * 3 + 2]];
}

describe('scaleMesh', () => {
  it('верхняя грань, scale (2,1,1): растяжение по X относительно pivot', () => {
    const { mesh, weld, table } = setup();
    const { selection } = selectTopQuad(mesh);
    const affected = collectAffectedVertices(selection, table, weld);
    const pivot = computePivot(mesh, selection, { weld, table })!.center;
    expect(pivot[1]).toBeCloseTo(0.5, 6); // центр крышки

    const moved = scaleMesh(mesh, { pivot, scale: [2, 1, 1], affectedVertices: affected, weld });

    for (const logical of affected) {
      const [x, y, z] = copyOf(mesh, weld, logical);
      const [mx, my, mz] = copyOf(moved, weld, logical);
      expect(mx).toBeCloseTo(pivot[0] + (x - pivot[0]) * 2, 6);
      expect(my).toBeCloseTo(y, 6);
      expect(mz).toBeCloseTo(z, 6);
    }
    // Незатронутые вершины (низ куба) не изменены
    for (let logical = 0; logical < weld.logicalCount; logical++) {
      if (affected.has(logical)) continue;
      expect(copyOf(moved, weld, logical)).toEqual(copyOf(mesh, weld, logical));
    }
  });

  it('scale (1,1,1) относительно произвольного pivot оставляет позиции равными', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const moved = scaleMesh(mesh, {
      pivot: [10, -3, 7],
      scale: [1, 1, 1],
      affectedVertices: affected,
      weld,
    });
    expect(moved.positions).toEqual(mesh.positions);
  });

  it('входной меш не мутируется', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const before = new Float32Array(mesh.positions);
    scaleMesh(mesh, { pivot: [0, 0, 0], scale: [3, 3, 3], affectedVertices: affected, weld });
    expect(mesh.positions).toEqual(before);
  });
});

describe('rotateMesh', () => {
  it('поворот вокруг Y на 90°: (x,y,z) → (z,y,-x) при pivot в начале координат', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const [x, y, z] = copyOf(mesh, weld, 0);
    const moved = rotateMesh(mesh, {
      pivot: [0, 0, 0],
      axis: [0, 1, 0],
      angle: Math.PI / 2,
      affectedVertices: affected,
      weld,
    });
    const [mx, my, mz] = copyOf(moved, weld, 0);
    expect(mx).toBeCloseTo(z, 6);
    expect(my).toBeCloseTo(y, 6);
    expect(mz).toBeCloseTo(-x, 6);
  });

  it('поворот верхней грани вокруг оси Y через pivot грани — крышка остаётся на месте', () => {
    const { mesh, weld, table } = setup();
    const { selection } = selectTopQuad(mesh);
    const affected = collectAffectedVertices(selection, table, weld);
    const pivot = computePivot(mesh, selection, { weld, table })!.center;
    const moved = rotateMesh(mesh, {
      pivot,
      axis: [0, 1, 0],
      angle: Math.PI / 3,
      affectedVertices: affected,
      weld,
    });
    // Все вершины крышки остались в плоскости y = 0.5
    for (const logical of affected) {
      const [, my] = copyOf(moved, weld, logical);
      expect(my).toBeCloseTo(0.5, 6);
    }
    // Незатронутые вершины не изменены
    for (let logical = 0; logical < weld.logicalCount; logical++) {
      if (affected.has(logical)) continue;
      expect(copyOf(moved, weld, logical)).toEqual(copyOf(mesh, weld, logical));
    }
  });

  it('расстояние до pivot сохраняется при повороте вокруг наклонной оси', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const pivot: [number, number, number] = [2, -1, 5];
    const [x, y, z] = copyOf(mesh, weld, 0);
    const d0 = Math.hypot(x - pivot[0], y - pivot[1], z - pivot[2]);
    const moved = rotateMesh(mesh, {
      pivot,
      axis: [1, 1, 1],
      angle: 0.7,
      affectedVertices: affected,
      weld,
    });
    const [mx, my, mz] = copyOf(moved, weld, 0);
    const d1 = Math.hypot(mx - pivot[0], my - pivot[1], mz - pivot[2]);
    expect(Math.abs(d1 - d0)).toBeLessThan(EPS);
  });

  it('бросает ошибку для нулевой оси', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    expect(() =>
      rotateMesh(mesh, {
        pivot: [0, 0, 0],
        axis: [0, 0, 0],
        angle: 1,
        affectedVertices: affected,
        weld,
      }),
    ).toThrow(/non-zero/);
  });

  it('общая вершина синхронна во всех копиях после поворота', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedFaces.add(0);
    const affected = collectAffectedVertices(selection, table, weld);
    const moved = rotateMesh(mesh, {
      pivot: [0, 0, 0],
      axis: [0, 0, 1],
      angle: 0.4,
      affectedVertices: affected,
      weld,
    });
    const reweld = buildVertexWeldMap(moved.positions);
    expect(reweld.logicalCount).toBe(weld.logicalCount);
    for (const logical of affected) {
      const copies = reweld.copies[logical];
      const o0 = copies[0] * 3;
      for (const copy of copies) {
        const o = copy * 3;
        expect(moved.positions[o]).toBeCloseTo(moved.positions[o0], 5);
        expect(moved.positions[o + 1]).toBeCloseTo(moved.positions[o0 + 1], 5);
        expect(moved.positions[o + 2]).toBeCloseTo(moved.positions[o0 + 2], 5);
      }
    }
  });
});

describe('scaleMeshBasis', () => {
  it('без axes совпадает со scaleMesh (мировые оси)', () => {
    const { mesh, weld, table } = setup();
    const { selection } = selectTopQuad(mesh);
    const affected = collectAffectedVertices(selection, table, weld);
    const pivot = computePivot(mesh, selection, { weld, table })!.center;

    const plain = scaleMesh(mesh, { pivot, scale: [2, 1, 1], affectedVertices: affected, weld });
    const basis = scaleMeshBasis(mesh, {
      pivot,
      scale: [2, 1, 1],
      affectedVertices: affected,
      weld,
    });
    expect(basis.positions).toEqual(plain.positions);
  });

  it('базис с повёрнутой осью X: масштаб вдоль диагонали (1,0,1)/√2', () => {
    const { mesh, weld, table } = setup();
    const { selection } = selectTopQuad(mesh);
    const affected = collectAffectedVertices(selection, table, weld);
    const pivot = computePivot(mesh, selection, { weld, table })!.center;
    const inv = 1 / Math.SQRT2;
    const diagonal: [number, number, number] = [inv, 0, inv];

    const moved = scaleMeshBasis(mesh, {
      pivot,
      axes: { x: diagonal, y: [0, 1, 0], z: [-inv, 0, inv] },
      scale: [2, 1, 1],
      affectedVertices: affected,
      weld,
    });

    for (const logical of affected) {
      const [x, y, z] = copyOf(mesh, weld, logical);
      const [mx, my, mz] = copyOf(moved, weld, logical);
      // Координата вдоль диагонали удваивается, поперечная — сохраняется
      const before = (x - pivot[0]) * inv + (z - pivot[2]) * inv;
      const after = (mx - pivot[0]) * inv + (mz - pivot[2]) * inv;
      expect(after).toBeCloseTo(before * 2, 6);
      const beforeCross = (mx - pivot[0]) * -inv + (mz - pivot[2]) * inv;
      const origCross = (x - pivot[0]) * -inv + (z - pivot[2]) * inv;
      expect(beforeCross).toBeCloseTo(origCross, 6);
      expect(my).toBeCloseTo(y, 6);
    }
  });
});
