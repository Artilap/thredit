import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh } from '../src/mesh';
import { edgeKey, extractEdges, type EdgeTable } from '../src/topology/edges';
import { buildCascadeEdgeKeys } from '../src/topology/dissolveCascade';
import { dissolveEdges } from '../src/topology/dissolveEdges';
import { computeFaceNormal } from '../src/topology/helpers';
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

function setup(mesh: EditableMesh) {
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { weld, table };
}

function keyOf(weld: VertexWeldMap, copyA: number, copyB: number): string {
  return edgeKey(weld.logicalIndices[copyA], weld.logicalIndices[copyB]);
}

/**
 * Ключ вершины по координатам копии. Логические id после dissolve
 * перенумеровываются, поэтому сравнение между мешами — по координатам.
 */
function coordKey(positions: Float32Array, copy: number): string {
  return `${positions[copy * 3]},${positions[copy * 3 + 1]},${positions[copy * 3 + 2]}`;
}

function hasCoord(mesh: EditableMesh, key: string): boolean {
  for (let copy = 0; copy < mesh.positions.length / 3; copy++) {
    if (coordKey(mesh.positions, copy) === key) return true;
  }
  return false;
}

/** Первое внутреннее ребро (2 смежные грани) */
function firstInteriorEdge(table: EdgeTable): string {
  for (const edge of table.edges.values()) {
    if (edge.faces.length === 2) return edge.key;
  }
  throw new Error('нет внутренних рёбер');
}

/** Меш замкнут: у всех рёбер ровно 2 смежные грани */
function expectClosed(table: EdgeTable): void {
  for (const edge of table.edges.values()) {
    expect(edge.faces.length).toBe(2);
  }
}

describe('buildCascadeEdgeKeys', () => {
  it('внутренняя вершина разворачивается в полный веер, граничная — нет', () => {
    // Сетка 2×2: диагональ (0,0)-(1,1) квада (0,0) — копия 0 грани 0 и
    // копия 2. Вершина (1,1) — внутренняя (все 6 рёбер по 2 грани),
    // (0,0) — угловая (есть граничные рёбра).
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const diag = keyOf(weld, 0, 2);
    const v11 = weld.logicalIndices[2];
    const effective = buildCascadeEdgeKeys(new Set([diag]), table);
    // Весь веер (1,1) — 6 рёбер — добавлен в эффективную выборку
    for (const key of table.vertexEdges.get(v11) ?? []) {
      expect(effective.has(key)).toBe(true);
    }
    expect(effective.size).toBe(6);
    // Вершина (0,0) не каскадируется: лишних рёбер нет
    const v00 = weld.logicalIndices[0];
    const at00 = (table.vertexEdges.get(v00) ?? []).filter((key) => effective.has(key));
    expect(at00).toEqual([diag]);
  });
});

describe('dissolveEdges: каскад вершин (useVerts по умолчанию)', () => {
  it('куб: растворение ребра удаляет обе вершины-конца, меш остаётся замкнутым', () => {
    const mesh = createCubeMesh(1);
    const { weld, table } = setup(mesh);
    const key = firstInteriorEdge(table);
    const edge = table.edges.get(key)!;
    const endA = coordKey(mesh.positions, edge.faces[0].copyA);
    const endB = coordKey(mesh.positions, edge.faces[0].copyB);

    const result = dissolveEdges(mesh, new Set([key]), table);
    expect(result).not.toBe(mesh);

    // Вершины-концы удалены из меша
    expect(hasCoord(result, endA)).toBe(false);
    expect(hasCoord(result, endB)).toBe(false);

    // Растворённое ребро не восстановлено
    const nextTable = extractEdges(result);
    for (const e of nextTable.edges.values()) {
      const ks = [
        coordKey(nextTable.positions, e.faces[0].copyA),
        coordKey(nextTable.positions, e.faces[0].copyB),
      ];
      expect(ks.includes(endA) && ks.includes(endB)).toBe(false);
    }

    // Меш замкнут: у всех рёбер ровно 2 грани (дыр нет)
    expectClosed(nextTable);

    // Число граней изменилось (регион из 7 граней → 3 треугольника: 12→8)
    expect(result.positions.length / 9).toBe(8);
  });

  it('сетка 2×2: внутренний конец (1,1) удалён, граничный (0,0) остался', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const diag = keyOf(weld, 0, 2); // (0,0)-(1,1)
    const result = dissolveEdges(mesh, new Set([diag]), table);
    expect(result).not.toBe(mesh);
    expect(hasCoord(result, '1,1,0')).toBe(false); // внутренний конец удалён
    expect(hasCoord(result, '0,0,0')).toBe(true); // граничный конец остался
    // Регион = веер (1,1) из 6 граней → шестиугольник → 4 треугольника:
    // 8 − 6 + 4 = 6 граней
    expect(result.positions.length / 9).toBe(6);
    // Winding сохранён: все нормали +Z
    const faceCount = result.positions.length / 9;
    for (let face = 0; face < faceCount; face++) {
      const [, , nz] = computeFaceNormal(result.positions, face);
      expect(nz).toBeCloseTo(1, 6);
    }
  });

  it('сетка 2×2: ребро с граничным концом — каскад только у внутреннего конца', () => {
    // Ребро (1,0)-(1,1): грань 0 копии 1 и 2. (1,0) — на границе (есть
    // граничные рёбра), (1,1) — внутренняя. Веер (1,1) = 6 граней →
    // шестиугольник → 4 треугольника.
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const key = keyOf(weld, 1, 2);
    const result = dissolveEdges(mesh, new Set([key]), table);
    expect(hasCoord(result, '1,0,0')).toBe(true); // граничный конец остался
    expect(hasCoord(result, '1,1,0')).toBe(false); // внутренний удалён
    // 8 − 6 + 4 = 6 граней
    expect(result.positions.length / 9).toBe(6);
  });

  it('дефолт (без options) равен явному useVerts: true', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const diag = keyOf(weld, 0, 2);
    const byDefault = dissolveEdges(mesh, new Set([diag]), table);
    const explicit = dissolveEdges(mesh, new Set([diag]), table, { useVerts: true });
    expect(byDefault.positions).toEqual(explicit.positions);
    expect(byDefault.faceMaterials).toEqual(explicit.faceMaterials);
  });

  it('куб с useVerts: false — прежнее поведение (флип диагонали, 12 граней)', () => {
    const mesh = createCubeMesh(1);
    const { weld, table } = setup(mesh);
    const key = firstInteriorEdge(table);
    const edge = table.edges.get(key)!;
    const endA = coordKey(mesh.positions, edge.faces[0].copyA);
    const endB = coordKey(mesh.positions, edge.faces[0].copyB);
    const result = dissolveEdges(mesh, new Set([key]), table, { useVerts: false });
    expect(result).not.toBe(mesh);
    expect(result.positions.length / 9).toBe(12); // число граней не меняется
    expect(hasCoord(result, endA)).toBe(true); // вершины-концы на месте
    expect(hasCoord(result, endB)).toBe(true);
    expectClosed(extractEdges(result)); // куб остался замкнутым
  });

  it('все рёбра куба — no-op и с каскадом (замкнутый регион без контура)', () => {
    const mesh = createCubeMesh(1);
    const { table } = setup(mesh);
    expect(dissolveEdges(mesh, new Set(table.edges.keys()), table)).toBe(mesh);
  });
});
