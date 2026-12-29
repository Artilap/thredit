import { describe, expect, it } from 'vitest';
import { createCylinderMesh, createSphereMesh } from '../src/createPrimitiveMeshes';
import { extractEdges } from '../src/topology/edges';
import { selectEdgeLoop } from '../src/topology/edgeLoop';
import { buildVertexWeldMap, logicalPosition } from '../src/topology/weldVertices';

const EPS = 1e-6;
const WIDTH = 8;
const HEIGHT = 6;

function setupSphere() {
  const mesh = createSphereMesh(0.5, WIDTH, HEIGHT);
  const weld = buildVertexWeldMap(mesh.positions);
  const table = extractEdges(mesh, weld);
  return { mesh, weld, table };
}

type Setup = ReturnType<typeof setupSphere>;

/** Вертикальное ребро: концы на разной широте (Y различается) и на одной долготе */
function isVerticalEdge(s: Setup, key: string): boolean {
  const edge = s.table.edges.get(key);
  if (!edge) return false;
  const a = logicalPosition(s.mesh.positions, s.weld, edge.a);
  const b = logicalPosition(s.mesh.positions, s.weld, edge.b);
  if (Math.abs(a[1] - b[1]) < EPS) return false;
  // диагонали квадов сферы тоже меняют Y — отсекаем по долготе
  return sameLongitude(a[0], a[2], b[0], b[2]);
}

/** Одна долгота (векторы (x,z) коллинеарны и сонаправлены; полюс — на любой) */
function sameLongitude(ax: number, az: number, bx: number, bz: number): boolean {
  const pole = (x: number, z: number) => Math.abs(x) < EPS && Math.abs(z) < EPS;
  if (pole(ax, az) || pole(bx, bz)) return true;
  return Math.abs(ax * bz - az * bx) < EPS && ax * bx + az * bz > 0;
}

/** Рёбра одной меридиональной колонки (одна долгота, вертикальные) */
function columnEdges(s: Setup, longitudeKey: string): string[] {
  const edge = s.table.edges.get(longitudeKey);
  if (!edge) throw new Error('эталонное ребро не найдено');
  const a = logicalPosition(s.mesh.positions, s.weld, edge.a);
  const b = logicalPosition(s.mesh.positions, s.weld, edge.b);
  const bx = b[0], bz = b[2];
  return [...s.table.edges.values()]
    .filter((e) => isVerticalEdge(s, e.key))
    .filter((e) => {
      const p = logicalPosition(s.mesh.positions, s.weld, e.a);
      const q = logicalPosition(s.mesh.positions, s.weld, e.b);
      return sameLongitude(p[0], p[2], bx, bz) && sameLongitude(q[0], q[2], bx, bz);
    })
    .map((e) => e.key);
}

function middleVerticalEdge(s: Setup): string {
  const found = [...s.table.edges.values()].find((e) => {
    if (!isVerticalEdge(s, e.key)) return false;
    const a = logicalPosition(s.mesh.positions, s.weld, e.a);
    const b = logicalPosition(s.mesh.positions, s.weld, e.b);
    // не спица: оба конца не в полюсе (|Y| < 0.4 при радиусе 0.5)
    return Math.max(Math.abs(a[1]), Math.abs(b[1])) < 0.4;
  });
  if (!found) throw new Error('среднее вертикальное ребро не найдено');
  return found.key;
}
describe('edge loop на сфере (кривой веер-полюс)', () => {
  it('Alt+клик по вертикальному ребру — меридиан от полюса до полюса, без рёбер соседних колонок', () => {
    const s = setupSphere();
    const key = middleVerticalEdge(s);
    const loop = selectEdgeLoop(s.table, key);
    // Ровно HEIGHT вертикальных рёбер колонки: ряды 0-1 … (H-1)-H, включая 2 спицы
    expect(loop.size).toBe(HEIGHT);
    for (const k of loop) expect(isVerticalEdge(s, k)).toBe(true);
    // Спицы в полюса включены (по одной с каждой стороны)
    const spokes = [...loop].filter((k) => {
      const e = s.table.edges.get(k)!;
      const a = logicalPosition(s.mesh.positions, s.weld, e.a);
      const b = logicalPosition(s.mesh.positions, s.weld, e.b);
      return Math.max(Math.abs(a[1]), Math.abs(b[1])) > 0.45;
    });
    expect(spokes.length).toBe(2);
    // Все рёбра — одна и та же колонка (одна долгота)
    expect([...loop].sort()).toEqual(columnEdges(s, key).sort());
  });

  it('старт с любого квад-ребра колонки даёт то же множество; старт со спицы — одно ребро', () => {
    const s = setupSphere();
    const column = columnEdges(s, middleVerticalEdge(s));
    expect(column.length).toBe(HEIGHT);
    const expected = selectEdgeLoop(s.table, middleVerticalEdge(s));
    // спицы — концевые рёбра колонки (упираются в полюс, |Y| ~ 0.5)
    const spokes = column.filter((k) => {
      const e = s.table.edges.get(k)!;
      const a = logicalPosition(s.mesh.positions, s.weld, e.a);
      const b = logicalPosition(s.mesh.positions, s.weld, e.b);
      return Math.max(Math.abs(a[1]), Math.abs(b[1])) > 0.45;
    });
    expect(spokes.length).toBe(2);
    for (const k of column) {
      if (spokes.includes(k)) continue;
      expect(selectEdgeLoop(s.table, k)).toEqual(expected);
    }
    // Спица: её грани — треугольники веера (не квад), правило Blender
    // останавливается с обеих сторон — выделяется одиночное ребро
    expect(selectEdgeLoop(s.table, spokes[0]).size).toBe(1);
  });
});

describe('регресс: плоская крышка цилиндра — кольцо вертикальных рёбер', () => {
  it('Alt+клик по вертикальному ребру цилиндра с крышками — кольцо из всех N', () => {
    const mesh = createCylinderMesh(0.5, 1, 16);
    const weld = buildVertexWeldMap(mesh.positions);
    const table = extractEdges(mesh, weld);
    // вертикальные рёбра: ΔY и одна долгота (диагонали боковых квадов тоже меняют Y)
    const verticals = [...table.edges.values()].filter((e) => {
      const a = logicalPosition(mesh.positions, weld, e.a);
      const b = logicalPosition(mesh.positions, weld, e.b);
      if (Math.abs(a[1] - b[1]) < EPS) return false;
      return sameLongitude(a[0], a[2], b[0], b[2]);
    });
    expect(verticals.length).toBe(16);
    const loop = selectEdgeLoop(table, verticals[0].key);
    expect(loop.size).toBe(16);
    // замкнутое кольцо: старт с любого ребра даёт то же множество
    expect(selectEdgeLoop(table, [...loop][5])).toEqual(loop);
  });
});
