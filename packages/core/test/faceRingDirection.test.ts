import { describe, expect, it } from 'vitest';
import { createSphereMesh } from '../src/createPrimitiveMeshes';
import type { EditableMesh } from '../src/mesh';
import { extractEdges } from '../src/topology/edges';
import { quadBoundaryEdges, selectFaceRing } from '../src/topology/edgeLoop';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

const WIDTH = 8; // сегментов по долготе
const HEIGHT = 6; // сегментов по широте

function setup() {
  const mesh = createSphereMesh(0.5, WIDTH, HEIGHT);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

type Setup = ReturnType<typeof setup>;

/** Ребро горизонтальное, если его концы на одной широте (равный Y) */
function isHorizontal({ mesh, weld, table }: Setup, key: string): boolean {
  const edge = table.edges.get(key);
  if (!edge) throw new Error(`edge ${key} not found`);
  const ya = logicalPosition(mesh.positions, weld, edge.a)[1];
  const yb = logicalPosition(mesh.positions, weld, edge.b)[1];
  return Math.abs(ya - yb) < 1e-6;
}

/**
 * Серединный квад сферы: не прилегает к полюсам (|Y| всех вершин < 0.4),
 * у него есть и горизонтальные, и вертикальные граничные рёбра.
 */
function findMidQuad(setup: Setup) {
  const { table } = setup;
  for (let face = 0; face < table.faceEdges.length; face++) {
    const mate = table.quadMate[face];
    if (mate < 0) continue;
    const boundary = quadBoundaryEdges(table, face);
    if (boundary.length !== 4) continue;
    const horizontal = boundary.filter((key) => isHorizontal(setup, key));
    const nearPole = boundary.some((key) => {
      const edge = table.edges.get(key);
      if (!edge) return true;
      const ya = Math.abs(logicalPosition(setup.mesh.positions, setup.weld, edge.a)[1]);
      const yb = Math.abs(logicalPosition(setup.mesh.positions, setup.weld, edge.b)[1]);
      return Math.max(ya, yb) > 0.4;
    });
    if (!nearPole && horizontal.length === 2) {
      return { face, mate, boundary };
    }
  }
  throw new Error('серединный квад не найден');
}

describe('quadBoundaryEdges', () => {
  it('возвращает 4 граничных ребра квада без диагонали', () => {
    const s = setup();
    const { face, mate, boundary } = findMidQuad(s);
    expect(boundary.length).toBe(4);
    expect(new Set(boundary).size).toBe(4);
    // Диагональ — общее ребро грани и её mate — не входит в граничные
    const shared = s.table.faceEdges[face].filter((key) => s.table.faceEdges[mate].includes(key));
    for (const key of shared) expect(boundary).not.toContain(key);
  });

  it('одинокий треугольник — 3 ребра', () => {
    const mesh: EditableMesh = {
      id: 'tri',
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      colors: null,
      uvs: null,
      faceMaterials: new Map(),
    };
    const table = extractEdges(mesh);
    expect(quadBoundaryEdges(table, 0).length).toBe(3);
  });
});

describe('направление кольца граней по стартовому ребру (сфера)', () => {
  it('горизонтальное стартовое ребро — вертикальная полоса (сектор)', () => {
    const s = setup();
    const { face, mate, boundary } = findMidQuad(s);
    const hEdge = boundary.find((key) => isHorizontal(s, key));
    expect(hEdge).toBeDefined();
    const sector = selectFaceRing(s.table, face, hEdge);
    // Полоса от полюса до полюса: квады одного меридиана + веера полюсов
    expect(sector.size).toBe(2 * (HEIGHT - 1));
    expect(sector.has(face)).toBe(true);
    expect(sector.has(mate)).toBe(true);
  });

  it('вертикальное стартовое ребро — горизонтальное кольцо', () => {
    const s = setup();
    const { face, mate, boundary } = findMidQuad(s);
    const vEdge = boundary.find((key) => !isHorizontal(s, key));
    expect(vEdge).toBeDefined();
    const ring = selectFaceRing(s.table, face, vEdge);
    // Кольцо вокруг сферы: 2 треугольника на каждый сегмент долготы
    expect(ring.size).toBe(2 * WIDTH);
    expect(ring.has(face)).toBe(true);
    expect(ring.has(mate)).toBe(true);
  });

  it('направления дают разные множества граней', () => {
    const s = setup();
    const { face, boundary } = findMidQuad(s);
    const hEdge = boundary.find((key) => isHorizontal(s, key));
    const vEdge = boundary.find((key) => !isHorizontal(s, key));
    const sector = selectFaceRing(s.table, face, hEdge);
    const ring = selectFaceRing(s.table, face, vEdge);
    expect(sector).not.toEqual(ring);
  });

  it('без startEdgeKey выбор детерминирован минимальной парой (a, b)', () => {
    const s = setup();
    const { face, boundary } = findMidQuad(s);
    let best = boundary[0];
    for (const key of boundary) {
      const edge = s.table.edges.get(key);
      const bestEdge = s.table.edges.get(best);
      if (!edge || !bestEdge) continue;
      if (edge.a < bestEdge.a || (edge.a === bestEdge.a && edge.b < bestEdge.b)) best = key;
    }
    expect(selectFaceRing(s.table, face)).toEqual(selectFaceRing(s.table, face, best));
  });
});
