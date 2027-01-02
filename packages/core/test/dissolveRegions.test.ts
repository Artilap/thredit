import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh } from '../src/mesh';
import { edgeKey, extractEdges } from '../src/topology/edges';
import { buildDissolveRegions } from '../src/topology/dissolve';
import { buildVertexWeldMap, type VertexWeldMap } from '../src/topology/weldVertices';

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

/** Замкнутый веер: центр + 5 вершин обода (аналог крышки цилиндра) */
function createFanMesh(): EditableMesh {
  const center: [number, number, number] = [0, 0, 0];
  const positions: number[] = [];
  for (let k = 0; k < 5; k++) {
    const a = (2 * Math.PI * k) / 5;
    const b = (2 * Math.PI * (k + 1)) / 5;
    const pa: [number, number, number] = [Math.cos(a), Math.sin(a), 0];
    const pb: [number, number, number] = [Math.cos(b), Math.sin(b), 0];
    positions.push(...center, ...pa, ...pb);
  }
  return {
    id: 'fan',
    positions: new Float32Array(positions),
    colors: null,
    uvs: null,
    faceMaterials: new Map(),
  };
}

/** Три треугольника с общим ребром a-b (non-manifold fixture) */
function createNonManifoldMesh(): EditableMesh {
  const a: [number, number, number] = [0, 0, 0];
  const b: [number, number, number] = [1, 0, 0];
  const c: [number, number, number] = [0, 1, 0];
  const d: [number, number, number] = [0, 0, 1];
  const e: [number, number, number] = [0, -1, 0];
  return {
    id: 'nonmanifold',
    positions: new Float32Array([...a, ...b, ...c, ...b, ...a, ...d, ...a, ...b, ...e]),
    colors: null,
    uvs: null,
    faceMaterials: new Map(),
  };
}

function setup(mesh: EditableMesh) {
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { weld, table };
}

/** Ключ ребра по копиям двух вершин */
function keyOf(weld: VertexWeldMap, copyA: number, copyB: number): string {
  return edgeKey(weld.logicalIndices[copyA], weld.logicalIndices[copyB]);
}

describe('buildDissolveRegions', () => {
  it('диагональ квада: регион из 2 граней, контур из 4 вершин', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    // Грань 0: (0,0)(1,0)(1,1), грань 1: (0,0)(1,1)(0,1) — диагональ (0,0)-(1,1)
    const { regions } = buildDissolveRegions(mesh, new Set([keyOf(weld, 0, 4)]), table);
    expect(regions).toHaveLength(1);
    expect(regions[0].faces).toEqual([0, 1]);
    expect(regions[0].loop).toHaveLength(4);
    expect(new Set(regions[0].loop).size).toBe(4);
  });

  it('цепочка из 3 рёбер: регион из 4 граней, простой контур из 6 вершин', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    // Рёбра через центр (1,1): (1,0)-(1,1) [f0,f3], (1,1)-(2,1) [f3,f6],
    // диагональ (1,1)-(2,2) [f6,f7] — соединяют грани 0,3,6,7
    const keys = new Set([
      keyOf(weld, 1, 2), // грань 0: (1,0)-(1,1)
      keyOf(weld, 18, 19), // грань 6: (1,1)-(2,1)
      keyOf(weld, 18, 20), // грань 6: (1,1)-(2,2) — диагональ
    ]);
    const { regions } = buildDissolveRegions(mesh, keys, table);
    expect(regions).toHaveLength(1);
    expect(regions[0].faces).toEqual([0, 3, 6, 7]);
    expect(regions[0].loop).toHaveLength(6);
  });

  it('замкнутый веер: растворение всех спиц убирает центр из контура', () => {
    const mesh = createFanMesh();
    const { weld, table } = setup(mesh);
    const centerLogical = weld.logicalIndices[0];
    const spokes = new Set<string>();
    for (const edge of table.edges.values()) {
      if ((edge.a === centerLogical || edge.b === centerLogical) && edge.faces.length === 2) {
        spokes.add(edge.key);
      }
    }
    expect(spokes.size).toBe(5);
    const { regions } = buildDissolveRegions(mesh, spokes, table);
    expect(regions).toHaveLength(1);
    expect(regions[0].faces).toHaveLength(5);
    expect(regions[0].loop).toHaveLength(5);
    expect(regions[0].loop).not.toContain(centerLogical);
  });

  it('все 6 рёбер через центр сетки 2×2 — простой октагон без центра', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const centerLogical = weld.logicalIndices[2]; // копия (1,1) грани 0
    const throughCenter = new Set<string>();
    for (const edge of table.edges.values()) {
      if ((edge.a === centerLogical || edge.b === centerLogical) && edge.faces.length === 2) {
        throughCenter.add(edge.key);
      }
    }
    expect(throughCenter.size).toBe(6);
    const { regions } = buildDissolveRegions(mesh, throughCenter, table);
    expect(regions).toHaveLength(1);
    // В регион входят 6 граней (по 2 на квад, кроме квадов ниже-справа и
    // выше-слева, не содержащих центр); контур — шестиугольник без центра
    expect(regions[0].faces).toHaveLength(6);
    expect(regions[0].loop).toHaveLength(6);
    expect(regions[0].loop).not.toContain(centerLogical);
  });

  it('кольцо вокруг исключённого квада (аннул) — регион с двумя контурами', () => {
    const mesh = createGridMesh(3, 3);
    const { table } = setup(mesh);
    // 8 рёбер между соседними «кольцевыми» квадами вокруг центра (1,1)-(2,2):
    // рёбра с 2 гранями, обе грани не принадлежат центральному кваду
    const centerQuadFaces = new Set([8, 9]); // quad(1,1): faces 2*(1*3+1), +1
    const ring = new Set<string>();
    for (const edge of table.edges.values()) {
      if (edge.faces.length !== 2) continue;
      const f0 = edge.faces[0].faceIndex;
      const f1 = edge.faces[1].faceIndex;
      if (!centerQuadFaces.has(f0) && !centerQuadFaces.has(f1)) ring.add(edge.key);
    }
    // 16 рёбер между «кольцевыми» квадами вокруг центра: 8 линий сетки +
    // 8 диагоналей кольцевых квадов (все с 2 гранями вне центрального квада)
    expect(ring.size).toBe(16);
    const { regions } = buildDissolveRegions(mesh, ring, table);
    expect(regions).toHaveLength(1);
    // Внешняя граница (периметр сетки 3×3 — 12 вершин) + внутренняя
    // «дырка» вокруг центрального квада (4 вершины)
    expect(regions[0].loop).toHaveLength(12);
    expect(regions[0].otherLoops).toHaveLength(1);
    expect(regions[0].otherLoops[0].loop).toHaveLength(4);
  });

  it('граничное ребро сетки — no-op (регионов нет)', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    // Ребро (0,0)-(1,0) нижней границы: копии 0 и 1 грани 0
    const { regions, droppedFaces } = buildDissolveRegions(mesh, new Set([keyOf(weld, 0, 1)]), table);
    expect(regions).toHaveLength(0);
    expect(droppedFaces).toHaveLength(0);
  });

  it('все рёбра замкнутого меша (куб) — регионов нет (пустой контур)', () => {
    const mesh = createCubeMesh(1);
    const { table } = setup(mesh);
    const { regions, droppedFaces } = buildDissolveRegions(mesh, new Set(table.edges.keys()), table);
    expect(regions).toHaveLength(0);
    expect(droppedFaces).toHaveLength(0);
  });

  it('два независимых ребра — два региона', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const d1 = keyOf(weld, 0, 4); // диагональ квада (0,0): (0,0)-(1,1)
    const d2 = keyOf(weld, 18, 20); // диагональ квада (1,1): (1,1)-(2,2)
    const { regions } = buildDissolveRegions(mesh, new Set([d1, d2]), table);
    expect(regions).toHaveLength(2);
  });

  it('non-manifold ребро (3 грани) — пропускается (растворение не выполняется)', () => {
    const mesh = createNonManifoldMesh();
    const { weld, table } = setup(mesh);
    const { regions, droppedFaces } = buildDissolveRegions(mesh, new Set([keyOf(weld, 0, 1)]), table);
    expect(regions).toHaveLength(0);
    expect(droppedFaces).toHaveLength(0);
  });

  it('неизвестный ключ ребра — пропускается (no-op)', () => {
    const mesh = createGridMesh(1, 1);
    const { table } = setup(mesh);
    const { regions, droppedFaces } = buildDissolveRegions(mesh, new Set(['999-1000']), table);
    expect(regions).toHaveLength(0);
    expect(droppedFaces).toHaveLength(0);
  });

  it('вырожденный «флаг» из двух зеркальных граней — обе грани отбрасываются', () => {
    // Две грани с общим набором вершин (противоположный winding):
    // растворение их общего ребра схлопывает поверхность
    const mesh: EditableMesh = {
      id: 'flap',
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0]),
      colors: null,
      uvs: null,
      faceMaterials: new Map(),
    };
    const { weld, table } = setup(mesh);
    const { regions, droppedFaces } = buildDissolveRegions(mesh, new Set([keyOf(weld, 0, 1)]), table);
    expect(regions).toHaveLength(0);
    expect(droppedFaces).toEqual([0, 1]);
  });
});