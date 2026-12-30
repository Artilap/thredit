import { describe, expect, it } from 'vitest';
import {
  buildVertexWeldMap,
  capFaces,
  createConeMesh,
  createCubeMesh,
  createCylinderMesh,
  createSphereMesh,
  emptySelection,
  extractEdges,
  applyPick,
  logicalPosition,
  type EditableMesh,
  type EdgeTable,
  type VertexWeldMap,
} from '../src';

const EPS = 1e-6;

function setup(mesh: EditableMesh): { weld: VertexWeldMap; table: EdgeTable } {
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { weld, table };
}

function approx(a: [number, number, number], b: [number, number, number]): boolean {
  return a.every((v, i) => Math.abs(v - b[i]) < EPS);
}

/** Логическая вершина по координатам (для центров крышек и полюсов) */
function vertexAt(
  mesh: EditableMesh,
  weld: VertexWeldMap,
  p: [number, number, number],
): number {
  for (let i = 0; i < weld.logicalCount; i++) {
    if (approx(logicalPosition(mesh.positions, weld, i), p)) return i;
  }
  throw new Error(`logical vertex not found at ${p.join(',')}`);
}

function findFaceWithVertex(table: EdgeTable, v: number): number {
  for (let face = 0; face < table.faceVertices.length; face++) {
    if (table.faceVertices[face].includes(v)) return face;
  }
  throw new Error(`no face contains vertex ${v}`);
}

describe('capFaces: торцы цилиндра и конуса', () => {
  it('торец цилиндра — все 16 треугольников крышки вокруг центра', () => {
    const mesh = createCylinderMesh();
    const { weld, table } = setup(mesh);
    const top = vertexAt(mesh, weld, [0, 0.5, 0]);
    const cap = capFaces(table, findFaceWithVertex(table, top));
    expect(cap).not.toBeNull();
    expect(cap!.length).toBe(16);
    for (const face of cap!) {
      expect(table.quadMate[face]).toBe(-1); // клинья веера не спарены в квады
      expect(table.faceVertices[face]).toContain(top);
    }
  });

  it('верхний и нижний торцы цилиндра — разные непересекающиеся веера', () => {
    const mesh = createCylinderMesh();
    const { weld, table } = setup(mesh);
    const topCap = capFaces(table, findFaceWithVertex(table, vertexAt(mesh, weld, [0, 0.5, 0])));
    const bottomCap = capFaces(table, findFaceWithVertex(table, vertexAt(mesh, weld, [0, -0.5, 0])));
    expect(topCap!.length).toBe(16);
    expect(bottomCap!.length).toBe(16);
    for (const face of bottomCap!) expect(topCap).not.toContain(face);
  });

  it('основание конуса — веер из 16 треугольников', () => {
    const mesh = createConeMesh();
    const { weld, table } = setup(mesh);
    const base = vertexAt(mesh, weld, [0, -0.5, 0]);
    const cap = capFaces(table, findFaceWithVertex(table, base));
    expect(cap).not.toBeNull();
    expect(cap!.length).toBe(16);
  });

  it('апекс конуса, полюс сферы и грани куба — не торцы', () => {
    const cone = createConeMesh();
    const coneTopo = setup(cone);
    const apex = vertexAt(cone, coneTopo.weld, [0, 0.5, 0]);
    expect(capFaces(coneTopo.table, findFaceWithVertex(coneTopo.table, apex))).toBeNull();

    const sphere = createSphereMesh(0.5, 8, 6);
    const sphereTopo = setup(sphere);
    let pole = 0;
    for (let v = 1; v < sphereTopo.weld.logicalCount; v++) {
      const [, y] = logicalPosition(sphere.positions, sphereTopo.weld, v);
      const [, py] = logicalPosition(sphere.positions, sphereTopo.weld, pole);
      if (Math.abs(y) > Math.abs(py)) pole = v;
    }
    expect(capFaces(sphereTopo.table, findFaceWithVertex(sphereTopo.table, pole))).toBeNull();

    const cube = createCubeMesh(1);
    const cubeTopo = setup(cube);
    expect(capFaces(cubeTopo.table, 0)).toBeNull();
  });
});

describe('applyPick с торцами', () => {
  it('клик по торцу цилиндра выделяет весь веер', () => {
    const mesh = createCylinderMesh();
    const { weld, table } = setup(mesh);
    const face = findFaceWithVertex(table, vertexAt(mesh, weld, [0, 0.5, 0]));
    const cap = capFaces(table, face)!;
    const sel = applyPick(emptySelection(), { type: 'face', faceIndex: face }, 'set', table.quadMate, table);
    expect(sel.selectedFaces).toEqual(new Set(cap));
    expect(sel.mode).toBe('face');
  });

  it('клик по боковому кваду цилиндра по-прежнему выделяет пару треугольников', () => {
    const mesh = createCylinderMesh();
    const { table } = setup(mesh);
    const sel = applyPick(emptySelection(), { type: 'face', faceIndex: 0 }, 'set', table.quadMate, table);
    expect(sel.selectedFaces).toEqual(new Set([0, 1]));
  });

  it('без таблицы (обратная совместимость) клик по торцу выделяет один треугольник', () => {
    const mesh = createCylinderMesh();
    const { weld, table } = setup(mesh);
    const face = findFaceWithVertex(table, vertexAt(mesh, weld, [0, 0.5, 0]));
    const sel = applyPick(emptySelection(), { type: 'face', faceIndex: face }, 'set', table.quadMate);
    expect(sel.selectedFaces).toEqual(new Set([face]));
  });

  it('Shift+клик добавляет весь торец, повторный Shift+клик по нему же снимает', () => {
    const mesh = createCylinderMesh();
    const { weld, table } = setup(mesh);
    const face = findFaceWithVertex(table, vertexAt(mesh, weld, [0, 0.5, 0]));
    const cap = capFaces(table, face)!;
    const added = applyPick(emptySelection(), { type: 'face', faceIndex: face }, 'toggle', table.quadMate, table);
    expect(added.selectedFaces).toEqual(new Set(cap));
    const last = cap[cap.length - 1];
    const removed = applyPick(added, { type: 'face', faceIndex: last }, 'toggle', table.quadMate, table);
    expect(removed.selectedFaces.size).toBe(0);
  });

  it('клик по боковой грани конуса (апекс — не торец) выделяет один треугольник', () => {
    const mesh = createConeMesh();
    const { weld, table } = setup(mesh);
    const apexFace = findFaceWithVertex(table, vertexAt(mesh, weld, [0, 0.5, 0]));
    const sel = applyPick(emptySelection(), { type: 'face', faceIndex: apexFace }, 'set', table.quadMate, table);
    expect(sel.selectedFaces).toEqual(new Set([apexFace]));
  });
});