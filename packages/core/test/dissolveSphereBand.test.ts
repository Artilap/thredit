import { describe, expect, it } from 'vitest';
import { createSphereMesh } from '../src/createPrimitiveMeshes';
import { dissolveEdges } from '../src/topology/dissolveEdges';
import { dissolveFaces } from '../src/topology/dissolveFaces';
import { extractEdges } from '../src/topology/edges';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';
import type { EditableMesh } from '../src/mesh';

const EPS = 1e-4;
const WIDTH = 16;

function setupSphere() {
  const mesh = createSphereMesh(0.5, WIDTH, 12);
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
function checkIntegrity(mesh: EditableMesh): MeshIntegrity {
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

/** Широты сферы: уникальные Y логических вершин по возрастанию */
function latitudes(s: Setup): number[] {
  const ys = new Set<number>();
  for (let logical = 0; logical < s.weld.logicalCount; logical++) {
    ys.add(Number(logicalPosition(s.mesh.positions, s.weld, logical)[1].toFixed(4)));
  }
  return [...ys].sort((a, b) => a - b);
}

function faceCentroidY(mesh: EditableMesh, face: number): number {
  const base = face * 9;
  return (mesh.positions[base + 1] + mesh.positions[base + 4] + mesh.positions[base + 7]) / 3;
}

/** Грани строго между широтами yLow и yHigh (целые ряды квадов) */
function facesBetween(s: Setup, yLow: number, yHigh: number): Set<number> {
  const faces = new Set<number>();
  const faceCount = s.mesh.positions.length / 9;
  for (let f = 0; f < faceCount; f++) {
    const y = faceCentroidY(s.mesh, f);
    if (y > yLow + EPS && y < yHigh - EPS) faces.add(f);
  }
  return faces;
}

/** Горизонтальные рёбра на широте y (оба конца на одной высоте) */
function horizontalEdgesAt(s: Setup, y: number): Set<string> {
  const edges = new Set<string>();
  for (const edge of s.table.edges.values()) {
    const a = logicalPosition(s.mesh.positions, s.weld, edge.a);
    const b = logicalPosition(s.mesh.positions, s.weld, edge.b);
    if (Math.abs(a[1] - y) < EPS && Math.abs(b[1] - y) < EPS) edges.add(edge.key);
  }
  return edges;
}

/** Широта, ближайшая к экватору (для выделения средних рядов) */
function equatorLatitude(s: Setup): number {
  const lats = latitudes(s);
  return lats.reduce((best, y) => (Math.abs(y) < Math.abs(best) ? y : best), lats[0]);
}

const INTACT: MeshIntegrity = {
  openEdges: 0,
  nonManifold: 0,
  zeroAreaTriangles: 0,
  inwardNormals: 0,
};

describe('regression: dissolve кольца горизонтальных граней сферы (2 контура границы)', () => {
  it('базовая сфера проходит все инварианты (санити хелпера)', () => {
    const s = setupSphere();
    expect(checkIntegrity(s.mesh)).toEqual(INTACT);
  });

  it('dissolveFaces одного ряда у экватора: замкнуто, манифольд, нормали наружу', () => {
    const s = setupSphere();
    const k = latitudes(s).indexOf(equatorLatitude(s));
    // Один ряд квадов — между соседними широтами lats[k] и lats[k+1]
    const band = facesBetween(s, latitudes(s)[k], latitudes(s)[k + 1]);
    expect(band.size).toBe(WIDTH * 2); // полный ряд: 16 квадов × 2 треугольника
    const facesBefore = s.mesh.positions.length / 9;
    const result = dissolveFaces(s.mesh, band, s.table);
    // Переправа: |верхний контур| + |нижний контур| = 32 треугольника
    expect(result.positions.length / 9).toBe(facesBefore);
    expect(checkIntegrity(result)).toEqual(INTACT);
  });

  it('dissolveFaces двух рядов: число граней уменьшается, инварианты сохранены', () => {
    const s = setupSphere();
    const k = latitudes(s).indexOf(equatorLatitude(s));
    const band = facesBetween(s, latitudes(s)[k - 1], latitudes(s)[k + 1]);
    expect(band.size).toBe(WIDTH * 4);
    const facesBefore = s.mesh.positions.length / 9;
    const result = dissolveFaces(s.mesh, band, s.table);
    expect(result.positions.length / 9).toBeLessThan(facesBefore);
    expect(checkIntegrity(result)).toEqual(INTACT);
  });

  it('dissolveEdges широтного кольца (useVerts: false): инварианты сохранены', () => {
    const s = setupSphere();
    const ring = horizontalEdgesAt(s, equatorLatitude(s));
    expect(ring.size).toBe(WIDTH);
    // Без каскада кольцо не сливает ряды: каждое ребро — свой квад-регион,
    // триангуляция по другой диагонали (число граней не меняется)
    const facesBefore = s.mesh.positions.length / 9;
    const result = dissolveEdges(s.mesh, ring, s.table, { useVerts: false });
    expect(result.positions.length / 9).toBe(facesBefore);
    expect(checkIntegrity(result)).toEqual(INTACT);
  });

  it('dissolveEdges широтного кольца с каскадом: инварианты сохранены', () => {
    const s = setupSphere();
    const ring = horizontalEdgesAt(s, equatorLatitude(s));
    const result = dissolveEdges(s.mesh, ring, s.table);
    expect(checkIntegrity(result)).toEqual(INTACT);
  });
});
