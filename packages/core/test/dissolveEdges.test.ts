import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh } from '../src/mesh';
import { edgeKey, extractEdges, type EdgeTable } from '../src/topology/edges';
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

/**
 * Ключ вершины по координатам копии. Логические id после dissolve
 * перенумеровываются (weld по порядку появления копий), поэтому сравнение
 * рёбер между разными мешами — только по координатам.
 */
function coordKey(positions: Float32Array, copy: number): string {
  return `${positions[copy * 3]},${positions[copy * 3 + 1]},${positions[copy * 3 + 2]}`;
}

/** Координаты концов ребра (по первой смежной грани) */
function edgeCoordKeys(table: EdgeTable, key: string): Set<string> {
  const edge = table.edges.get(key);
  if (!edge || edge.faces.length === 0) return new Set();
  return new Set([
    coordKey(table.positions, edge.faces[0].copyA),
    coordKey(table.positions, edge.faces[0].copyB),
  ]);
}

describe('dissolveEdges', () => {
  it('диагональ квада: 8 граней → 7, контур квада покрыт двумя треугольниками', () => {
    const mesh = createGridMesh(2, 2);
    const { weld, table } = setup(mesh);
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table, { useVerts: false });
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
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table, { useVerts: false });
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
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table, { useVerts: false });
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
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 4)]), table, { useVerts: false });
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

  it('non-manifold ребро — пропуск (no-op, тот же объект mesh)', () => {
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
    expect(dissolveEdges(mesh, new Set([keyOf(weld, 0, 1)]), table)).toBe(mesh);
  });

  it('неизвестный ключ ребра — no-op (тот же объект mesh)', () => {
    const mesh = createGridMesh(1, 1);
    const { table } = setup(mesh);
    expect(dissolveEdges(mesh, new Set(['999-1000']), table)).toBe(mesh);
  });

  it('non-manifold ребро пропускается, остальные выбранные рёбра растворяются', () => {
    // Сетка 1×1 + два «плавника» на нижнем ребре (0,0)-(1,0) → 3 грани на ребре
    const base = createGridMesh(1, 1);
    const extra: number[] = [
      0, 0, 0, 1, 0, 0, 0, -1, 0,
      1, 0, 0, 0, 0, 0, 1, -1, 0,
    ];
    const mesh: EditableMesh = {
      id: 'nm2',
      positions: new Float32Array([...base.positions, ...extra]),
      colors: null,
      uvs: null,
      faceMaterials: new Map(),
    };
    const { weld, table } = setup(mesh);
    const nmKey = keyOf(weld, 0, 1);
    expect(table.edges.get(nmKey)?.faces.length).toBe(3);
    const diagKey = keyOf(weld, 0, 4); // диагональ квада (0,0)-(1,1)
    const result = dissolveEdges(mesh, new Set([nmKey, diagKey]), table);
    expect(result).not.toBe(mesh);
    // Регион из граней 0,1 → 2 треугольника; плавники (грани 2,3) не тронуты
    expect(result.positions.length / 9).toBe(4);
    const nextTable = extractEdges(result);
    expect(nextTable.edges.get(nmKey)?.faces.length).toBe(3);
  });

  it('растворение ребра: новые треугольники — по другой диагонали (растворённое ребро не восстанавливается)', () => {
    // Регрессия: ear clipping / fan fallback могли выбрать исходную диагональ
    // (v1-v2) — растворение становилось визуальным no-op
    const mesh = createGridMesh(1, 1);
    const { weld, table } = setup(mesh);
    const diag = keyOf(weld, 0, 4); // (0,0)-(1,1)
    // Координаты концов растворённого ребра (копия 0 грани 0 и копия 4 грани 1)
    const endA = coordKey(mesh.positions, 0);
    const endB = coordKey(mesh.positions, 4);
    const prevPositions = mesh.positions;
    const result = dissolveEdges(mesh, new Set([diag]), table);
    expect(result).not.toBe(mesh);
    // Геометрия изменилась (не тихий no-op)
    expect(result.positions).not.toEqual(prevPositions);
    // Ни одна новая грань не содержит ребро (endA, endB)
    for (let face = 0; face < 2; face++) {
      const corners = faceCorners(result, face).map((c) => c.join(','));
      const restored = corners.includes(endA) && corners.includes(endB);
      expect(restored).toBe(false);
    }
    // Общее ребро двух новых граней — другая диагональ (1,0)-(0,1)
    const nextTable = extractEdges(result);
    const sharedKey = nextTable.faceEdges[0].find((k) => nextTable.faceEdges[1].includes(k));
    expect(sharedKey).toBeDefined();
    expect(edgeCoordKeys(nextTable, sharedKey!)).toEqual(new Set(['1,0,0', '0,1,0']));
    expect(nextTable.edges.get(sharedKey!)?.faces.length).toBe(2);
  });

  it('вырожденный флаг (две зеркальные грани) — обе грани отброшены', () => {
    const mesh: EditableMesh = {
      id: 'flap',
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0]),
      colors: null,
      uvs: null,
      faceMaterials: new Map(),
    };
    const { weld, table } = setup(mesh);
    const result = dissolveEdges(mesh, new Set([keyOf(weld, 0, 1)]), table);
    expect(result).not.toBe(mesh);
    expect(result.positions.length).toBe(0);
    expect(result.faceMaterials.size).toBe(0);
  });

  it('последовательные dissolve на кубе: перпендикулярные грани, растворённые рёбра не восстанавливаются', () => {
    // Регрессия: рёбра между перпендикулярными гранями дают неплоские квады
    // регионов; ретриангуляция должна идти по другой диагонали, а не
    // восстанавливать растворённое ребро (тихий no-op со старой геометрией).
    const firstDissolvable = (t: EdgeTable): string => {
      for (const edge of t.edges.values()) {
        if (edge.faces.length === 2) return edge.key;
      }
      throw new Error('нет рёбер с двумя гранями');
    };
    const faceArea = (positions: Float32Array, face: number): number => {
      const [ax, ay, az] = [positions[face * 9], positions[face * 9 + 1], positions[face * 9 + 2]];
      const [bx, by, bz] = [positions[face * 9 + 3], positions[face * 9 + 4], positions[face * 9 + 5]];
      const [cx, cy, cz] = [positions[face * 9 + 6], positions[face * 9 + 7], positions[face * 9 + 8]];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    };

    let mesh = createCubeMesh(1);
    let { table: currentTable } = setup(mesh);
    expect(mesh.positions.length).toBe(12 * 9);

    for (let step = 0; step < 2; step++) {
      const key = firstDissolvable(currentTable);
      const edge = currentTable.edges.get(key)!;
      // Координаты концов растворённого ребра — из позиций ДО dissolve
      // (копии из старой таблицы индексируют старый positions; после
      // dissolve логические id перенумеровываются)
      const endA = coordKey(mesh.positions, edge.faces[0].copyA);
      const endB = coordKey(mesh.positions, edge.faces[0].copyB);
      const prevPositions = mesh.positions;
      const next = dissolveEdges(mesh, new Set([key]), currentTable, { useVerts: false });
      expect(next).not.toBe(mesh);
      // Геометрия изменилась: триангуляция не восстановила растворённое ребро
      expect(next.positions).not.toEqual(prevPositions);
      mesh = next;
      const weld = buildVertexWeldMap(mesh.positions);
      currentTable = extractEdges(mesh, weld);
      // Число граней не меняется: 2 треугольника региона → 2 треугольника
      expect(mesh.positions.length / 9).toBe(12);
      // Все грани невырожденны (нет нулевой площади)
      for (let face = 0; face < 12; face++) {
        expect(faceArea(mesh.positions, face)).toBeGreaterThan(0);
      }
      // Растворённое ребро не восстановлено ретриангуляцией
      const recreated = [...currentTable.edges.values()].some((e) => {
        const ks = edgeCoordKeys(currentTable, e.key);
        return ks.has(endA) && ks.has(endB);
      });
      expect(recreated).toBe(false);
    }
  });
});