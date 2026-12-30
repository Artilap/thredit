import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh, SelectionState } from '../src/mesh';
import { extractEdges, faceNormal } from '../src/topology';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';
import { collectAffectedVertices } from '../src/transform/affectedVertices';
import { computePivot } from '../src/transform/pivot';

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

function expectClose(actual: readonly number[], expected: readonly number[]): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) {
    expect(Math.abs(actual[i] - expected[i])).toBeLessThan(EPS);
  }
}

function normalize(v: readonly number[]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / len, v[1] / len, v[2] / len];
}

describe('collectAffectedVertices', () => {
  it('объединяет вершины граней, рёбер и вершин без дублей', () => {
    const { mesh, weld, table } = setup();
    // Две смежные грани: 3 + 3 вершины минус 2 общих = 4 уникальные?
    // У треугольников куба общее ребро → 2 общие логические вершины.
    const faceA = table.quadMate[0] >= 0 ? 0 : 0;
    const sharedKey = table.faceEdges[0].find((k) => table.faceEdges[1].includes(k));
    const selection = emptySelection();
    selection.selectedFaces.add(faceA);
    selection.selectedFaces.add(1);
    const affected = collectAffectedVertices(selection, table, weld);
    const faceVerts = new Set([...table.faceVertices[0], ...table.faceVertices[1]]);
    expect(affected).toEqual(faceVerts);

    // Дополнение: выделенное ребро и вершина входят в объединение
    const selection2 = emptySelection();
    selection2.selectedEdges.add(sharedKey!);
    const edge = table.edges.get(sharedKey!)!;
    selection2.selectedVertices.add(weld.logicalCount - 1);
    const affected2 = collectAffectedVertices(selection2, table, weld);
    expect(affected2).toEqual(new Set([edge.a, edge.b, weld.logicalCount - 1]));
  });

  it('бросает ошибку для грани вне диапазона', () => {
    const { weld, table } = setup();
    const selection = emptySelection();
    selection.selectedFaces.add(999);
    expect(() => collectAffectedVertices(selection, table, weld)).toThrow(/out of range/);
  });
});

describe('computePivot', () => {
  it('возвращает null для пустого выделения', () => {
    const { mesh, weld, table } = setup();
    expect(computePivot(mesh, emptySelection(), { weld, table })).toBeNull();
  });

  it('центр одной грани — среднее её логических вершин, Z — нормаль грани', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedFaces.add(0);
    const pivot = computePivot(mesh, selection, { weld, table })!;
    expect(pivot).not.toBeNull();

    const verts = table.faceVertices[0];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const v of verts) {
      const [x, y, z] = logicalPosition(mesh.positions, weld, v);
      cx += x;
      cy += y;
      cz += z;
    }
    expectClose(pivot.center, [cx / 3, cy / 3, cz / 3]);
    expect(pivot.orientation).toBe('local');
    expectClose(pivot.localAxes!.z, normalize(faceNormal(mesh.positions, 0)));
    // Ортонормальность осей
    const { x, y, z } = pivot.localAxes!;
    expect(Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2])).toBeLessThan(EPS);
    expectClose(y, [
      z[1] * x[2] - z[2] * x[1],
      z[2] * x[0] - z[0] * x[2],
      z[0] * x[1] - z[1] * x[0],
    ]);
  });

  it('центр ребра — середина его логических вершин, Z — направление ребра', () => {
    const { mesh, weld, table } = setup();
    const key = table.faceEdges[0][0];
    const edge = table.edges.get(key)!;
    const selection = emptySelection();
    selection.selectedEdges.add(key);
    const pivot = computePivot(mesh, selection, { weld, table })!;
    const a = logicalPosition(mesh.positions, weld, edge.a);
    const b = logicalPosition(mesh.positions, weld, edge.b);
    expectClose(pivot.center, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    expect(pivot.orientation).toBe('local');
    expectClose(pivot.localAxes!.z, normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
  });

  it('одна вершина — global-ориентация без localAxes', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const pivot = computePivot(mesh, selection, { weld, table })!;
    expectClose(pivot.center, logicalPosition(mesh.positions, weld, 0));
    expect(pivot.orientation).toBe('global');
    expect(pivot.localAxes).toBeUndefined();
  });

  it('две смежные грани: общие вершины не учитываются дважды', () => {
    const { mesh, weld, table } = setup();
    const selection = emptySelection();
    selection.selectedFaces.add(0);
    selection.selectedFaces.add(1);
    const pivot = computePivot(mesh, selection, { weld, table })!;

    const unique = new Set([...table.faceVertices[0], ...table.faceVertices[1]]);
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const v of unique) {
      const [x, y, z] = logicalPosition(mesh.positions, weld, v);
      cx += x;
      cy += y;
      cz += z;
    }
    expectClose(pivot.center, [cx / unique.size, cy / unique.size, cz / unique.size]);
  });

  it('строит зависимости сама, если они не переданы', () => {
    const { mesh } = setup();
    const selection = emptySelection();
    selection.selectedVertices.add(0);
    const pivot = computePivot(mesh, selection);
    expect(pivot).not.toBeNull();
  });
});
