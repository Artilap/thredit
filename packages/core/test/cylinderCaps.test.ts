import { describe, expect, it } from 'vitest';
import { createCylinderMesh } from '../src/createPrimitiveMeshes';
import { edgeKey, extractEdges, type EdgeTable } from '../src/topology/edges';
import { selectEdgeLoop, selectFaceRing } from '../src/topology/edgeLoop';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

const EPS = 1e-6;
type Mesh = ReturnType<typeof createCylinderMesh>;
type Weld = ReturnType<typeof buildVertexWeldMap>;

function setup(segments = 16) {
  const mesh = createCylinderMesh(0.5, 1, segments);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

function approx(a: [number, number, number], b: [number, number, number]): boolean {
  return a.every((v, i) => Math.abs(v - b[i]) < EPS);
}

function logicalByPosition(mesh: Mesh, weld: Weld, p: [number, number, number]): number {
  for (let i = 0; i < weld.logicalCount; i++) {
    if (approx(logicalPosition(mesh.positions, weld, i), p)) return i;
  }
  throw new Error(`logical vertex not found at ${p.join(',')}`);
}

function edgeBetween(
  table: EdgeTable,
  mesh: Mesh,
  weld: Weld,
  p1: [number, number, number],
  p2: [number, number, number],
): string {
  const a = logicalByPosition(mesh, weld, p1);
  const b = logicalByPosition(mesh, weld, p2);
  const key = edgeKey(a, b);
  if (!table.edges.has(key)) throw new Error(`edge not found: ${key}`);
  return key;
}

/** Римские вершины (y = ±h/2, радиус 0.5) и центры крышек (x = z = 0) */
function rimVertices(mesh: Mesh, weld: Weld, y: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < weld.logicalCount; i++) {
    const [x, vy, z] = logicalPosition(mesh.positions, weld, i);
    if (Math.abs(vy - y) < EPS && Math.abs(Math.hypot(x, z) - 0.5) < EPS) result.push(i);
  }
  return result;
}

function isCenter(mesh: Mesh, weld: Weld, v: number): boolean {
  const [x, , z] = logicalPosition(mesh.positions, weld, v);
  return Math.hypot(x, z) < EPS;
}

describe('createCylinderMesh с крышками: таблица рёбер', () => {
  it('структура: 64 треугольника, 34 логические вершины, 96 рёбер', () => {
    const { mesh, weld, table } = setup();
    expect(mesh.positions.length).toBe(64 * 3 * 3);
    expect(weld.logicalCount).toBe(34); // 16+16 обод + 2 центра крышек
    expect(table.edges.size).toBe(96);
  });

  it('боковая поверхность — 16 квадов, треугольники крышек не спарены', () => {
    const { table } = setup();
    let sideQuads = 0;
    for (let face = 0; face < 32; face++) {
      expect(table.quadMate[face]).toBe(face % 2 === 0 ? face + 1 : face - 1);
      sideQuads += 1;
    }
    expect(sideQuads).toBe(32);
    for (let face = 32; face < 64; face++) {
      expect(table.quadMate[face]).toBe(-1);
    }
  });

  it('спицы крышек не являются диагоналями квадов', () => {
    const { mesh, weld, table } = setup();
    let spokes = 0;
    for (const edge of table.edges.values()) {
      if (!isCenter(mesh, weld, edge.a) && !isCenter(mesh, weld, edge.b)) continue;
      spokes += 1;
      expect(edge.faces.length).toBe(2);
      const [first, second] = edge.faces;
      expect(table.quadMate[first.faceIndex]).not.toBe(second.faceIndex);
    }
    expect(spokes).toBe(32); // 16 спиц на крышку
  });
});

describe('selectEdgeLoop на цилиндре с крышками', () => {
  it('вертикальное ребро → замкнутое кольцо из всех 16 вертикальных рёбер', () => {
    const { mesh, weld, table } = setup();
    const top = rimVertices(mesh, weld, 0.5);
    const bottom = rimVertices(mesh, weld, -0.5);
    expect(top.length).toBe(16);
    const verticals = top
      .map((t) => {
        const [x, , z] = logicalPosition(mesh.positions, weld, t);
        return edgeBetween(table, mesh, weld, [x, 0.5, z], [x, -0.5, z]);
      })
      .map((key) => table.edges.get(key)!);
    expect(verticals.length).toBe(16);

    const loops = verticals.map((edge) => selectEdgeLoop(table, edge.key));
    // Все вертикальные рёбра дают одно и то же замкнутое кольцо
    for (const loop of loops) {
      expect(loop.size).toBe(16);
      expect(loop).toEqual(loops[0]);
    }
    // Кольцо состоит только из вертикальных рёбер
    for (const key of loops[0]) {
      const edge = table.edges.get(key)!;
      const ya = logicalPosition(mesh.positions, weld, edge.a)[1];
      const yb = logicalPosition(mesh.positions, weld, edge.b)[1];
      expect(Math.abs(ya - yb)).toBeCloseTo(1, 5);
    }
  });

  it('рёберное ребро обода → одиночное ребро (n-угольная крышка не моделируется)', () => {
    const { mesh, weld, table } = setup();
    for (const y of [0.5, -0.5]) {
      const rim = rimVertices(mesh, weld, y);
      for (let i = 0; i < rim.length; i++) {
        const a = logicalPosition(mesh.positions, weld, rim[i]);
        const b = logicalPosition(mesh.positions, weld, rim[(i + 1) % rim.length]);
        const key = edgeBetween(table, mesh, weld, a, b);
        expect(selectEdgeLoop(table, key).size).toBe(1);
      }
    }
  });

  it('спица крышки → одиночное ребро', () => {
    const { mesh, weld, table } = setup();
    for (const y of [0.5, -0.5]) {
      for (const v of rimVertices(mesh, weld, y)) {
        const p = logicalPosition(mesh.positions, weld, v);
        const key = edgeBetween(table, mesh, weld, p, [0, y, 0]);
        expect(selectEdgeLoop(table, key).size).toBe(1);
      }
    }
  });
});

describe('selectFaceRing на цилиндре с крышками', () => {
  it('боковое ребро → кольцо из 16 боковых квадов (32 треугольника)', () => {
    const { table } = setup();
    const ring = selectFaceRing(table, 0);
    expect(ring.size).toBe(32);
    for (const face of ring) expect(face).toBeLessThan(32);
  });

  it('треугольник крышки не образует кольцо (не спарен в квад)', () => {
    const { table } = setup();
    expect(selectFaceRing(table, 32).size).toBe(1);
    expect(selectFaceRing(table, 63).size).toBe(1);
  });
});
