import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh } from '../src/mesh';
import { edgeKey, extractEdges } from '../src/topology/edges';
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

/** Координаты вершин грани, округлённые до 1e-6 (для сравнения множеств) */
function faceCorners(mesh: EditableMesh, face: number): Array<[number, number, number]> {
  return [0, 1, 2].map((slot) => {
    const copy = face * 3 + slot;
    return [
      Math.round(mesh.positions[copy * 3] * 1e6) / 1e6,
      Math.round(mesh.positions[copy * 3 + 1] * 1e6) / 1e6,
      Math.round(mesh.positions[copy * 3 + 2] * 1e6) / 1e6,
    ] as [number, number, number];
  });
}

function setup(mesh: EditableMesh) {
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { weld, table };
}

function keyOf(weld: VertexWeldMap, copyA: number, copyB: number): string {
  return edgeKey(weld.logicalIndices[copyA], weld.logicalIndices[copyB]);
}

describe('dissolveEdges', () => {
  it('диагональ квада: 8 граней → 7, контур квада покрыт двумя треугольниками', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table);
    // Количество граней не меняется: 2 треугольника региона → 2 треугольника квада
    expect(result).not.toBe(mesh);
    expect(result.positions.length).toBe(mesh.positions.length);
    // Новые грани 0 и 1 — ретриангулированный квад (0,0)-(1,1)
    const merged = [...faceCorners(result, 0), ...faceCorners(result, 1)];
    const unique = new Set(merged.map((p) => p.join(',')));
    expect(unique.size).toBe(4);
    expect(unique).toContain('0,0,0');
    expect(unique).toContain('1,0,0');
    expect(unique).toContain('1,1,0');
    expect(unique).toContain('0,1,0');
    // Последняя грань не тронута
    expect(faceCorners(result, 7)).toEqual(faceCorners(mesh, 7));
  });

  it('winding сохранён: нормали новых граней +Z для CCW-сетки', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table);
    for (let face = 0; face < 8; face++) {
      const [nx, ny, nz] = computeFaceNormal(result.positions, face);
      expect(nx).toBeCloseTo(0, 6);
      expect(ny).toBeCloseTo(0, 6);
      expect(nz).toBeCloseTo(1, 6);
    }
  });

  it('пустая выборка и только граничные рёбра — тот же объект mesh (no-op)', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    expect(dissolveEdges(mesh, new Set(), table)).toBe(mesh);
    // Ребро нижней границы (копии 0 и 1 грани 0)
    expect(dissolveEdges(mesh, new Set([keyOf(weld, 0, 1)]), table)).toBe(mesh);
  });

  it('замкнутый веер: 5 граней → 3 треугольника, суммарная площадь сохранена', () => {
    const positions: number[] = [];
    for (let k = 0; k < 5; k++) {
      const a = (2 * Math.PI * k) / 5;
      const b = (2 * Math.PI * (k + 1)) / 5;
      positions.push(0, 0, 0, Math.cos(a), Math.sin(a), 0, Math.cos(b), Math.sin(b), 0);
    }
    const mesh: EditableMesh = {
      id: 'fan',
      positions: new Float32Array(positions),
      colors: null,
      uvs: null,
      faceMaterials: new Map(),
    };
    const { weld, table } = setup(mesh);
    const centerLogical = weld.logicalIndices[0];
    const spokes = new Set<string>();
    for (const edge of table.edges.values()) {
      if ((edge.a === centerLogical || edge.b === centerLogical) && edge.faces.length === 2) {
        spokes.add(edge.key);
      }
    }
    const result = dissolveEdges(mesh, spokes, table);
    expect(result.positions.length).toBe(3 * 9);
    const pentagonArea = 2.5 * Math.sin((2 * Math.PI) / 5);
    let total = 0;
    for (let face = 0; face < 3; face++) {
      const corners = faceCorners(result, face);
      const [ax, ay] = corners[0];
      const [bx, by] = corners[1];
      const [cx, cy] = corners[2];
      total += 0.5 * Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    }
    expect(total).toBeCloseTo(pentagonArea, 5);
  });

  it('colors и uvs переносятся из репрезентативных копий', () => {
    const mesh = createGridMesh(2, 2);
    const copyCount = mesh.positions.length / 3;
    mesh.colors = new Float32Array(copyCount * 3);
    mesh.uvs = new Float32Array(copyCount * 2);
    for (let copy = 0; copy < copyCount; copy++) {
      mesh.colors[copy * 3] = copy;
      mesh.colors[copy * 3 + 1] = copy;
      mesh.colors[copy * 3 + 2] = copy;
      mesh.uvs[copy * 2] = copy;
      mesh.uvs[copy * 2 + 1] = copy;
    }
    const { weld, table } = setup(mesh);
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table);
    const newCopyCount = result.positions.length / 3;
    expect(result.colors?.length).toBe(newCopyCount * 3);
    expect(result.uvs?.length).toBe(newCopyCount * 2);
    // Цвет каждой копии постоянен внутри вершины (значение = индекс копии)
    for (let copy = 0; copy < newCopyCount; copy++) {
      const value = result.colors![copy * 3];
      expect(result.colors![copy * 3 + 1]).toBe(value);
      expect(result.colors![copy * 3 + 2]).toBe(value);
      expect(result.uvs![copy * 2]).toBe(value);
      expect(result.uvs![copy * 2 + 1]).toBe(value);
    }
  });

  it('faceMaterials: материал первой грани региона — на всех треугольниках региона', () => {
    const mesh = createGridMesh(2, 2);
    mesh.faceMaterials.set(0, { color: '#ff0000' });
    mesh.faceMaterials.set(1, { color: '#00ff00' });
    mesh.faceMaterials.set(7, { color: '#0000ff' });
    const { weld, table } = setup(mesh);
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table);
    // Регион = бывшие грани 0,1 → материал грани 0 на новых гранях 0,1
    expect(result.faceMaterials.get(0)).toEqual({ color: '#ff0000' });
    expect(result.faceMaterials.get(1)).toEqual({ color: '#ff0000' });
    // Грань 7 не перемещалась (число граней не изменилось)
    expect(result.faceMaterials.get(7)).toEqual({ color: '#0000ff' });
    expect(result.faceMaterials.size).toBe(3);
  });

  it('все рёбра замкнутого куба — no-op (пустой контур региона)', () => {
    const mesh = createCubeMesh(1);
    const { table } = setup(mesh);
    expect(dissolveEdges(mesh, new Set(table.edges.keys()), table)).toBe(mesh);
  });

  it('non-manifold ребро — Error с контекстом', () => {
    const positions: number[] = [
      0, 0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 0, 1, 0, 0, 0, 0, 1,
      0, 0, 0, 1, 0, 0, 0, -1, 0,
    ];
    const mesh: EditableMesh = {
      id: 'nm',
      positions: new Float32Array(positions),
      colors: null,
      uvs: null,
      faceMaterials: new Map(),
    };
    const { weld, table } = setup(mesh);
    expect(() => dissolveEdges(mesh, new Set([keyOf(weld, 0, 1)]), table)).toThrowError(/non-manifold/);
  });
});