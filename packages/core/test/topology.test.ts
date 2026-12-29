import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh } from '../src/mesh';
import { edgeKey, extractEdges, type EdgeTable } from '../src/topology/edges';
import { selectEdgeLoop, selectFaceRing } from '../src/topology/edgeLoop';
import {
  applyEdgeLoopPick,
  applyFaceRingPick,
  applyPick,
  clearSelection,
  emptySelection,
  selectAll,
} from '../src/topology/selectionOps';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

const EPS = 1e-6;

function setup() {
  const mesh = createCubeMesh(1);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

/** Плоская сетка cols×rows квадов в плоскости XY (квад = 2 треугольника) */
function createGridMesh(cols: number, rows: number): EditableMesh {
  const positions: number[] = [];
  const push = (x: number, y: number) => positions.push(x, y, 0);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      push(i, j);
      push(i + 1, j);
      push(i + 1, j + 1);
      push(i, j);
      push(i + 1, j + 1);
      push(i, j + 1);
    }
  }
  return {
    id: 'grid',
    positions: new Float32Array(positions),
    colors: null,
    uvs: null,
    faceMaterials: new Map(),
  };
}

/** Боковая поверхность цилиндра из квадов (без крышек), ряды по z = 0..rows */
function createCylinderSideMesh(cols: number, rows: number): EditableMesh {
  const positions: number[] = [];
  const at = (k: number, row: number): [number, number, number] => {
    const angle = (2 * Math.PI * (k % cols)) / cols;
    return [Math.cos(angle), Math.sin(angle), row];
  };
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < cols; k++) {
      const a = at(k, row);
      const b = at(k + 1, row);
      const c = at(k + 1, row + 1);
      const d = at(k, row + 1);
      positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return {
    id: 'cylinder',
    positions: new Float32Array(positions),
    colors: null,
    uvs: null,
    faceMaterials: new Map(),
  };
}

/** Одиночный треугольник (меш без квадов) */
function createTriangleMesh(): EditableMesh {
  return {
    id: 'tri',
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    colors: null,
    uvs: null,
    faceMaterials: new Map(),
  };
}

function setupGrid(cols = 3, rows = 2) {
  const mesh = createGridMesh(cols, rows);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

function setupCylinder(cols = 4, rows = 2) {
  const mesh = createCylinderSideMesh(cols, rows);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

function setupTriangle() {
  const mesh = createTriangleMesh();
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

type Mesh = ReturnType<typeof createCubeMesh>;
type Weld = ReturnType<typeof buildVertexWeldMap>;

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

describe('buildVertexWeldMap (куб 1×1)', () => {
  it('сваривает 36 копий в 8 логических вершин', () => {
    const { mesh, weld } = setup();
    expect(mesh.positions.length).toBe(36 * 3);
    expect(weld.logicalCount).toBe(8);
    expect(weld.logicalIndices.length).toBe(36);
    const totalCopies = weld.copies.reduce((sum, c) => sum + c.length, 0);
    expect(totalCopies).toBe(36);
    for (const copies of weld.copies) {
      expect(copies.length).toBeGreaterThanOrEqual(3);
      expect(copies.length).toBeLessThanOrEqual(6);
    }
  });

  it('логическая вершина читается по первой копии', () => {
    const { mesh, weld } = setup();
    const p = logicalPosition(mesh.positions, weld, 0);
    expect(p.every((v) => Math.abs(v) === 0.5)).toBe(true);
  });
});

describe('extractEdges (куб 1×1)', () => {
  it('18 уникальных рёбер: 12 граничных + 6 диагоналей, все с 2 гранями', () => {
    const { table } = setup();
    expect(table.edges.size).toBe(18);
    let boundary = 0;
    let diagonal = 0;
    for (const edge of table.edges.values()) {
      expect(edge.faces.length).toBe(2);
      expect(edge.a).toBeLessThan(edge.b);
      const [first, second] = edge.faces;
      if (table.quadMate[first.faceIndex] === second.faceIndex) diagonal += 1;
      else boundary += 1;
    }
    expect(boundary).toBe(12);
    expect(diagonal).toBe(6);
  });

  it('каждая из 12 граней имеет 3 ребра и 3 логические вершины', () => {
    const { table } = setup();
    expect(table.faceEdges.length).toBe(12);
    for (let face = 0; face < 12; face++) {
      expect(table.faceEdges[face].length).toBe(3);
      expect(new Set(table.faceVertices[face]).size).toBe(3);
    }
  });

  it('суммарные инциденции vertexEdges равны 2|E|', () => {
    const { table } = setup();
    let incidences = 0;
    for (const keys of table.vertexEdges.values()) incidences += keys.length;
    expect(incidences).toBe(36);
  });
});

describe('selectEdgeLoop (цепочка соприкасающихся рёбер)', () => {
  it('горизонтальное ребро среднего ряда → цепочка из 3 рёбер', () => {
    const { mesh, weld, table } = setupGrid();
    const left = edgeBetween(table, mesh, weld, [0, 1, 0], [1, 1, 0]);
    const mid = edgeBetween(table, mesh, weld, [1, 1, 0], [2, 1, 0]);
    const right = edgeBetween(table, mesh, weld, [2, 1, 0], [3, 1, 0]);
    expect(selectEdgeLoop(table, mid)).toEqual(new Set([left, mid, right]));
  });

  it('вертикальное ребро → 2 ребра, стоп на границе сетки', () => {
    const { mesh, weld, table } = setupGrid();
    const lower = edgeBetween(table, mesh, weld, [1, 0, 0], [1, 1, 0]);
    const upper = edgeBetween(table, mesh, weld, [1, 1, 0], [1, 2, 0]);
    expect(selectEdgeLoop(table, lower)).toEqual(new Set([lower, upper]));
  });

  it('замкнутое кольцо из 4 рёбер на цилиндре из квадов', () => {
    const { mesh, weld, table } = setupCylinder(4, 2);
    const ring = [
      edgeBetween(table, mesh, weld, [1, 0, 1], [0, 1, 1]),
      edgeBetween(table, mesh, weld, [0, 1, 1], [-1, 0, 1]),
      edgeBetween(table, mesh, weld, [-1, 0, 1], [0, -1, 1]),
      edgeBetween(table, mesh, weld, [0, -1, 1], [1, 0, 1]),
    ];
    expect(selectEdgeLoop(table, ring[0])).toEqual(new Set(ring));
  });

  it('куб: Alt+клик по вертикальному ребру → замкнутое кольцо из 4 параллельных рёбер', () => {
    const { mesh, weld, table } = setup();
    const ring = new Set([
      edgeBetween(table, mesh, weld, [0.5, -0.5, 0.5], [0.5, 0.5, 0.5]),
      edgeBetween(table, mesh, weld, [0.5, -0.5, -0.5], [0.5, 0.5, -0.5]),
      edgeBetween(table, mesh, weld, [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5]),
      edgeBetween(table, mesh, weld, [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5]),
    ]);
    expect(selectEdgeLoop(table, [...ring][0])).toEqual(ring);
    // старт с любого ребра кольца даёт то же множество
    expect(selectEdgeLoop(table, [...ring][2])).toEqual(ring);
  });

  it('куб: горизонтальное ребро → замкнутое кольцо из 4 параллельных рёбер', () => {
    const { mesh, weld, table } = setup();
    // Все рёбра, параллельные оси X, замыкаются в кольцо вокруг куба
    const ring = new Set([
      edgeBetween(table, mesh, weld, [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]),
      edgeBetween(table, mesh, weld, [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]),
      edgeBetween(table, mesh, weld, [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]),
      edgeBetween(table, mesh, weld, [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]),
    ]);
    expect(selectEdgeLoop(table, [...ring][0])).toEqual(ring);
  });

  it('диагональ квада не образует цикл', () => {
    const { mesh, weld, table } = setupGrid();
    const key = edgeBetween(table, mesh, weld, [0, 0, 0], [1, 1, 0]);
    expect(selectEdgeLoop(table, key)).toEqual(new Set([key]));
  });

  it('неизвестный ключ → пустое множество', () => {
    const { table } = setup();
    expect(selectEdgeLoop(table, '999-1000').size).toBe(0);
  });
});

describe('selectFaceRing (полоса соприкасающихся квадов)', () => {
  it('куб: кольцо вокруг любой грани — 4 квада (8 треугольников)', () => {
    const { table } = setup();
    const ring = selectFaceRing(table, 0);
    expect(ring.size).toBe(8);
    // каждая грань кольца имеет свою пару квада в кольце
    for (const face of ring) {
      expect(ring.has(table.quadMate[face])).toBe(true);
    }
    const quads = new Set<number>();
    for (const face of ring) quads.add(Math.min(face, table.quadMate[face]));
    expect(quads.size).toBe(4);
  });

  it('вертикальное стартовое ребро → горизонтальная полоса из 3 квадов', () => {
    const { mesh, weld, table } = setupGrid();
    const start = edgeBetween(table, mesh, weld, [1, 0, 0], [1, 1, 0]);
    expect(selectFaceRing(table, 2, start)).toEqual(new Set([0, 1, 2, 3, 4, 5]));
  });

  it('горизонтальное стартовое ребро → вертикальная полоса из 2 квадов', () => {
    const { mesh, weld, table } = setupGrid();
    const start = edgeBetween(table, mesh, weld, [1, 0, 0], [2, 0, 0]);
    expect(selectFaceRing(table, 2, start)).toEqual(new Set([2, 3, 8, 9]));
  });

  it('полоса останавливается на границе сетки', () => {
    const { mesh, weld, table } = setupGrid(2, 2);
    const start = edgeBetween(table, mesh, weld, [0, 0, 0], [0, 1, 0]);
    // кольцо вертикальных рёбер → горизонтальная полоса квадов (0,0) и (1,0)
    expect(selectFaceRing(table, 0, start)).toEqual(new Set([0, 1, 2, 3]));
  });

  it('на треугольном меше вырождается в одиночную грань', () => {
    const { table } = setupTriangle();
    expect(table.quadMate[0]).toBe(-1);
    expect(selectFaceRing(table, 0)).toEqual(new Set([0]));
  });
});

describe('selectionOps', () => {
  const { mesh, weld, table } = setup();
  const edgeA = edgeBetween(table, mesh, weld, [0.5, -0.5, 0.5], [0.5, 0.5, 0.5]);

  it('applyPick set заменяет выделение и ставит mode', () => {
    const prev = applyPick(emptySelection(), { type: 'face', faceIndex: 3 }, 'set');
    expect(prev.mode).toBe('face');
    expect(prev.selectedFaces).toEqual(new Set([3]));

    const next = applyPick(prev, { type: 'edge', edgeKey: edgeA }, 'set');
    expect(next.mode).toBe('edge');
    expect(next.selectedFaces.size).toBe(0);
    expect(next.selectedEdges).toEqual(new Set([edgeA]));
  });

  it('applyPick toggle добавляет и снимает, не трогая другие типы', () => {
    let sel = applyPick(emptySelection('vertex'), { type: 'vertex', vertexIndex: 0 }, 'toggle');
    sel = applyPick(sel, { type: 'vertex', vertexIndex: 1 }, 'toggle');
    expect(sel.selectedVertices).toEqual(new Set([0, 1]));
    expect(sel.mode).toBe('vertex');
    sel = applyPick(sel, { type: 'vertex', vertexIndex: 0 }, 'toggle');
    expect(sel.selectedVertices).toEqual(new Set([1]));
  });

  it('applyEdgeLoopPick на кубе выделяет кольцо из 4 рёбер и ставит mode', () => {
    const c = setup();
    const key = edgeBetween(c.table, c.mesh, c.weld, [0.5, -0.5, 0.5], [0.5, 0.5, 0.5]);
    const sel = applyEdgeLoopPick(emptySelection(), key, c.table, 'set');
    expect(sel.mode).toBe('edge');
    expect(sel.selectedEdges).toEqual(selectEdgeLoop(c.table, key));
    expect(sel.selectedEdges.size).toBe(4);
  });

  it('applyEdgeLoopPick set выделяет всю цепочку соприкасающихся рёбер', () => {
    const g = setupGrid();
    const mid = edgeBetween(g.table, g.mesh, g.weld, [1, 1, 0], [2, 1, 0]);
    const sel = applyEdgeLoopPick(emptySelection(), mid, g.table, 'set');
    expect(sel.mode).toBe('edge');
    expect(sel.selectedEdges).toEqual(selectEdgeLoop(g.table, mid));
    expect(sel.selectedEdges.size).toBe(3);
  });

  it('applyEdgeLoopPick toggle снимает полностью выделенный цикл', () => {
    const g = setupGrid();
    const mid = edgeBetween(g.table, g.mesh, g.weld, [1, 1, 0], [2, 1, 0]);
    const full = applyEdgeLoopPick(emptySelection(), mid, g.table, 'set');
    const toggled = applyEdgeLoopPick(full, mid, g.table, 'toggle');
    expect(toggled.selectedEdges.size).toBe(0);
    const partial = applyEdgeLoopPick(emptySelection(), mid, g.table, 'set');
    partial.selectedEdges.delete([...partial.selectedEdges][0]);
    const added = applyEdgeLoopPick(partial, mid, g.table, 'toggle');
    expect(added.selectedEdges).toEqual(selectEdgeLoop(g.table, mid));
  });

  it('applyFaceRingPick set выделяет кольцо граней и ставит mode', () => {
    const sel = applyFaceRingPick(emptySelection(), 0, table, 'set');
    expect(sel.mode).toBe('face');
    expect(sel.selectedFaces).toEqual(selectFaceRing(table, 0));
    expect(sel.selectedFaces.size).toBe(8);
  });

  it('applyFaceRingPick toggle снимает полностью выделенное кольцо', () => {
    const full = applyFaceRingPick(emptySelection(), 0, table, 'set');
    const toggled = applyFaceRingPick(full, 0, table, 'toggle');
    expect(toggled.selectedFaces.size).toBe(0);
    const partial = applyFaceRingPick(emptySelection(), 0, table, 'set');
    partial.selectedFaces.delete([...partial.selectedFaces][0]);
    const added = applyFaceRingPick(partial, 0, table, 'toggle');
    expect(added.selectedFaces).toEqual(selectFaceRing(table, 0));
  });

  it('selectAll и clearSelection', () => {
    const sel = selectAll(emptySelection(), table, weld);
    expect(sel.selectedFaces.size).toBe(12);
    expect(sel.selectedEdges.size).toBe(18);
    expect(sel.selectedVertices.size).toBe(8);
    const cleared = clearSelection(sel);
    expect(cleared.mode).toBe(sel.mode);
    expect(cleared.selectedFaces.size).toBe(0);
    expect(cleared.selectedEdges.size).toBe(0);
    expect(cleared.selectedVertices.size).toBe(0);
  });
});

describe('выделение грани целиком квадом (quadMate)', () => {
  const { table } = setup();
  const quad = (() => {
    for (let f = 0; f < table.faceEdges.length; f++) {
      if (table.quadMate[f] >= 0) return { f, mate: table.quadMate[f] };
    }
    throw new Error('в кубе не найден квад');
  })();

  it('applyPick set выделяет оба треугольника квада', () => {
    const sel = applyPick(
      emptySelection(),
      { type: 'face', faceIndex: quad.f },
      'set',
      table.quadMate,
    );
    expect(sel.selectedFaces).toEqual(new Set([quad.f, quad.mate]));
    expect(sel.mode).toBe('face');
  });

  it('toggle снимает весь квад, даже если кликнули по второй половине', () => {
    const sel = applyPick(
      emptySelection(),
      { type: 'face', faceIndex: quad.f },
      'set',
      table.quadMate,
    );
    const off = applyPick(sel, { type: 'face', faceIndex: quad.mate }, 'toggle', table.quadMate);
    expect(off.selectedFaces.size).toBe(0);
  });

  it('кольцо граней содержит обе половины кликнутого квада', () => {
    const ring = selectFaceRing(table, quad.f);
    expect(ring.has(quad.f)).toBe(true);
    expect(ring.has(quad.mate)).toBe(true);
    expect(ring.size).toBe(8);
  });

  it('без карты квадов (null) выделяется один треугольник', () => {
    const sel = applyPick(emptySelection(), { type: 'face', faceIndex: quad.f }, 'set');
    expect(sel.selectedFaces).toEqual(new Set([quad.f]));
  });
});