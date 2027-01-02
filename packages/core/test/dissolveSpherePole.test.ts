import { describe, expect, it } from 'vitest';
import { createSphereMesh } from '../src/createPrimitiveMeshes';
import { dissolveEdges } from '../src/topology/dissolveEdges';
import { extractEdges } from '../src/topology/edges';
import { selectEdgeLoop } from '../src/topology/edgeLoop';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

const EPS = 1e-6;
const WIDTH = 16;
const HEIGHT = 12;

function setupSphere() {
  const mesh = createSphereMesh(0.5, WIDTH, HEIGHT);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

type Setup = ReturnType<typeof setupSphere>;

interface MeshIntegrity {
  openEdges: number;
  nonManifold: number;
  zeroAreaTriangles: number;
  inwardNormals: number;
}

/** Инварианты целостности меша: замкнутость, манифольдность, ориентация */
function checkIntegrity(mesh: Setup['mesh']): MeshIntegrity {
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  let openEdges = 0;
  let nonManifold = 0;
  for (const edge of table.edges.values()) {
    if (edge.faces.length === 1) openEdges++;
    else if (edge.faces.length > 2) nonManifold++;
  }
  let zeroAreaTriangles = 0;
  let inwardNormals = 0;
  const faceCount = mesh.positions.length / 9;
  for (let f = 0; f < faceCount; f++) {
    const p: Array<[number, number, number]> = [0, 1, 2].map((i) => [
      mesh.positions[f * 9 + i * 3],
      mesh.positions[f * 9 + i * 3 + 1],
      mesh.positions[f * 9 + i * 3 + 2],
    ]);
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(n[0], n[1], n[2]) < 1e-9) {
      zeroAreaTriangles++;
      continue;
    }
    // Нормаль смотрит внутрь сферы (центр в начале координат): n·centroid < 0
    const c = [
      (p[0][0] + p[1][0] + p[2][0]) / 3,
      (p[0][1] + p[1][1] + p[2][1]) / 3,
      (p[0][2] + p[1][2] + p[2][2]) / 3,
    ];
    if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < -1e-9) inwardNormals++;
  }
  return { openEdges, nonManifold, zeroAreaTriangles, inwardNormals };
}

/** Вертикальное ребро: концы на разной широте (Y различается) и на одной долготе */
function isVerticalEdge(s: Setup, key: string): boolean {
  const edge = s.table.edges.get(key);
  if (!edge) return false;
  const a = logicalPosition(s.mesh.positions, s.weld, edge.a);
  const b = logicalPosition(s.mesh.positions, s.weld, edge.b);
  if (Math.abs(a[1] - b[1]) < EPS) return false;
  return sameLongitude(a[0], a[2], b[0], b[2]);
}

/** Одна долгота (векторы (x,z) коллинеарны и сонаправлены; полюс — на любой) */
function sameLongitude(ax: number, az: number, bx: number, bz: number): boolean {
  const pole = (x: number, z: number) => Math.abs(x) < EPS && Math.abs(z) < EPS;
  if (pole(ax, az) || pole(bx, bz)) return true;
  return Math.abs(ax * bz - az * bx) < EPS && ax * bx + az * bz > 0;
}

function middleVerticalEdge(s: Setup): string {
  const found = [...s.table.edges.values()].find((e) => {
    if (!isVerticalEdge(s, e.key)) return false;
    const a = logicalPosition(s.mesh.positions, s.weld, e.a);
    const b = logicalPosition(s.mesh.positions, s.weld, e.b);
    return Math.max(Math.abs(a[1]), Math.abs(b[1])) < 0.4;
  });
  if (!found) throw new Error('среднее вертикальное ребро не найдено');
  return found.key;
}

/** Спица: вертикальное ребро, один конец — полюс (|Y| ~ радиусу) */
function poleSpokeEdge(s: Setup): string {
  const found = [...s.table.edges.values()].find((e) => {
    if (!isVerticalEdge(s, e.key)) return false;
    const a = logicalPosition(s.mesh.positions, s.weld, e.a);
    const b = logicalPosition(s.mesh.positions, s.weld, e.b);
    return Math.max(Math.abs(a[1]), Math.abs(b[1])) > 0.45;
  });
  if (!found) throw new Error('спица к полюсу не найдена');
  return found.key;
}

describe('regression: dissolve рёбер на сфере у полюса (ось сферы)', () => {
  it('базовая сфера проходит все инварианты (санити хелпера)', () => {
    const s = setupSphere();
    expect(checkIntegrity(s.mesh)).toEqual({
      openEdges: 0,
      nonManifold: 0,
      zeroAreaTriangles: 0,
      inwardNormals: 0,
    });
  });

  it('меридиональная петля (до полюсов): замкнуто, манифольд, нормали наружу', () => {
    const s = setupSphere();
    const loop = selectEdgeLoop(s.table, middleVerticalEdge(s));
    expect(loop.size).toBe(HEIGHT);
    const result = dissolveEdges(s.mesh, loop, s.table);
    expect(result.positions.length).toBeLessThan(s.mesh.positions.length);
    const integrity = checkIntegrity(result);
    expect(integrity.openEdges).toBe(0);
    expect(integrity.nonManifold).toBe(0);
    expect(integrity.zeroAreaTriangles).toBe(0);
    expect(integrity.inwardNormals).toBe(0);
  });

  it('одиночная спица к полюсу: замкнуто, манифольд, нормали наружу', () => {
    const s = setupSphere();
    const result = dissolveEdges(s.mesh, new Set([poleSpokeEdge(s)]), s.table);
    const integrity = checkIntegrity(result);
    expect(integrity.openEdges).toBe(0);
    expect(integrity.nonManifold).toBe(0);
    expect(integrity.zeroAreaTriangles).toBe(0);
    expect(integrity.inwardNormals).toBe(0);
  });

  it('вертикальное ребро с каскадом (не доходит до полюса): инварианты сохранены', () => {
    const s = setupSphere();
    const result = dissolveEdges(s.mesh, new Set([middleVerticalEdge(s)]), s.table);
    const integrity = checkIntegrity(result);
    expect(integrity.openEdges).toBe(0);
    expect(integrity.nonManifold).toBe(0);
    expect(integrity.zeroAreaTriangles).toBe(0);
    expect(integrity.inwardNormals).toBe(0);
  });

  it('useVerts: false (флип диагонали квада): число граней не меняется, инварианты сохранены', () => {
    const s = setupSphere();
    const facesBefore = s.mesh.positions.length / 9;
    const result = dissolveEdges(s.mesh, new Set([middleVerticalEdge(s)]), s.table, {
      useVerts: false,
    });
    expect(result.positions.length / 9).toBe(facesBefore);
    const integrity = checkIntegrity(result);
    expect(integrity.openEdges).toBe(0);
    expect(integrity.nonManifold).toBe(0);
    expect(integrity.zeroAreaTriangles).toBe(0);
    expect(integrity.inwardNormals).toBe(0);
  });
});
