import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import { edgeKey, extractEdges, type EdgeTable } from '../src/topology/edges';
import { findQuadDiagonalKey, selectEdgeLoop } from '../src/topology/edgeLoop';
import {
  applyBoxPick,
  applyEdgeLoopPick,
  applyPick,
  clearSelection,
  emptySelection,
  selectAll,
  type PickTarget,
} from '../src/topology/selectionOps';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

const EPS = 1e-6;

function setup() {
  const mesh = createCubeMesh(1);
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

describe('selectEdgeLoop (куб 1×1)', () => {
  it('вертикальное ребро → цикл из 4 вертикальных рёбер', () => {
    const { mesh, weld, table } = setup();
    const key = edgeBetween(table, mesh, weld, [0.5, -0.5, 0.5], [0.5, 0.5, 0.5]);
    const loop = selectEdgeLoop(table, key);
    expect(loop.size).toBe(4);
    expect(loop.has(key)).toBe(true);
    for (const edgeKeyStr of loop) {
      const edge = table.edges.get(edgeKeyStr);
      expect(edge).toBeDefined();
      if (!edge) continue;
      const pa = logicalPosition(mesh.positions, weld, edge.a);
      const pb = logicalPosition(mesh.positions, weld, edge.b);
      // Вертикальность: x и z совпадают, y различается
      expect(pa[0]).toBeCloseTo(pb[0], 5);
      expect(pa[2]).toBeCloseTo(pb[2], 5);
      expect(pa[1]).not.toBeCloseTo(pb[1], 5);
    }
  });

  it('горизонтальное ребро верхней границы → замкнутый цикл из 4 рёбер', () => {
    const { mesh, weld, table } = setup();
    const key = edgeBetween(table, mesh, weld, [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]);
    const loop = selectEdgeLoop(table, key);
    expect(loop.size).toBe(4);
    expect(loop.has(key)).toBe(true);
    // Цикл не содержит диагоналей и связен: каждое ребро граничит с двумя
    const diagonalKey = findQuadDiagonalKey(table);
    for (const edgeKeyStr of loop) {
      const edge = table.edges.get(edgeKeyStr);
      expect(edge).toBeDefined();
      expect(edgeKeyStr).not.toBe(diagonalKey);
    }
  });

  it('диагональ квада не образует цикл', () => {
    const { table } = setup();
    const key = findQuadDiagonalKey(table);
    expect(key).not.toBeNull();
    if (!key) return;
    const loop = selectEdgeLoop(table, key);
    expect(loop.size).toBe(1);
    expect(loop.has(key)).toBe(true);
  });

  it('неизвестный ключ → пустое множество', () => {
    const { table } = setup();
    expect(selectEdgeLoop(table, '999-1000').size).toBe(0);
  });
});

describe('selectionOps', () => {
  const { mesh, weld, table } = setup();
  const edgeA = edgeBetween(table, mesh, weld, [0.5, -0.5, 0.5], [0.5, 0.5, 0.5]);
  const edgeB = edgeBetween(table, mesh, weld, [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5]);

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

  it('applyEdgeLoopPick set выделяет весь цикл', () => {
    const sel = applyEdgeLoopPick(emptySelection(), edgeA, table, 'set');
    expect(sel.mode).toBe('edge');
    expect(sel.selectedEdges.size).toBe(4);
    expect(sel.selectedEdges.has(edgeA)).toBe(true);
  });

  it('applyEdgeLoopPick toggle снимает полностью выделенный цикл', () => {
    const full = applyEdgeLoopPick(emptySelection(), edgeA, table, 'set');
    const toggled = applyEdgeLoopPick(full, edgeA, table, 'toggle');
    expect(toggled.selectedEdges.size).toBe(0);
    const partial = applyEdgeLoopPick(emptySelection(), edgeA, table, 'set');
    partial.selectedEdges.delete([...partial.selectedEdges][0]);
    const added = applyEdgeLoopPick(partial, edgeA, table, 'toggle');
    expect(added.selectedEdges).toEqual(selectEdgeLoop(table, edgeA));
  });

  it('applyBoxPick set заменяет, toggle комбинирует с существующим', () => {
    const targets: PickTarget[] = [
      { type: 'vertex', vertexIndex: 0 },
      { type: 'vertex', vertexIndex: 1 },
      { type: 'edge', edgeKey: edgeB },
    ];
    const boxed = applyBoxPick(emptySelection('face'), targets, 'set');
    expect(boxed.selectedVertices).toEqual(new Set([0, 1]));
    expect(boxed.selectedEdges).toEqual(new Set([edgeB]));
    expect(boxed.mode).toBe('face');

    const withFace = applyPick(boxed, { type: 'face', faceIndex: 5 }, 'set');
    const combined = applyBoxPick(withFace, [{ type: 'vertex', vertexIndex: 2 }], 'toggle');
    expect(combined.selectedVertices).toEqual(new Set([2]));
    expect(combined.selectedFaces).toEqual(new Set([5]));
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

  it('applyBoxPick разворачивает грани в квады', () => {
    const sel = applyBoxPick(
      emptySelection(),
      [{ type: 'face', faceIndex: quad.f }],
      'set',
      table.quadMate,
    );
    expect(sel.selectedFaces).toEqual(new Set([quad.f, quad.mate]));
  });

  it('без карты квадов (null) выделяется один треугольник', () => {
    const sel = applyPick(emptySelection(), { type: 'face', faceIndex: quad.f }, 'set');
    expect(sel.selectedFaces).toEqual(new Set([quad.f]));
  });
});