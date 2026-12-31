import { describe, expect, it } from 'vitest';
import { triangulatePolygon3D } from '../src/topology/earClip';
import { triangleArea, type Vec3 } from '../src/topology/helpers';

describe('triangulatePolygon3D', () => {
  it('квад в плоскости XY: 2 треугольника с сохранением ориентации (CCW → нормаль +Z)', () => {
    const square: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    const tris = triangulatePolygon3D(square);
    expect(tris).toHaveLength(2);
    for (const [a, b, c] of tris) {
      expect(triangleArea(square[a], square[b], square[c])).toBeCloseTo(0.5, 6);
    }
    // Сумма площадей = площадь квадрата
    const total = tris.reduce((s, [a, b, c]) => s + triangleArea(square[a], square[b], square[c]), 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('вогнутый L-полигон: n-2 треугольника, суммарная площадь верна', () => {
    const l: Vec3[] = [
      [0, 0, 0],
      [2, 0, 0],
      [2, 1, 0],
      [1, 1, 0],
      [1, 2, 0],
      [0, 2, 0],
    ];
    const tris = triangulatePolygon3D(l);
    expect(tris).toHaveLength(4);
    const total = tris.reduce((s, [a, b, c]) => s + triangleArea(l[a], l[b], l[c]), 0);
    expect(total).toBeCloseTo(3, 6);
  });

  it('невыпуклая вершина не выбирается как ухо раньше времени (правильный порядок обхода)', () => {
    // Звезда-«бумеранг»: контур с одной вогнутой вершиной
    const arrow: Vec3[] = [
      [0, 0, 0],
      [2, 0, 0],
      [2, 2, 0],
      [1, 1, 0],
      [0, 2, 0],
    ];
    const tris = triangulatePolygon3D(arrow);
    expect(tris).toHaveLength(3);
    const total = tris.reduce((s, [a, b, c]) => s + triangleArea(arrow[a], arrow[b], arrow[c]), 0);
    expect(total).toBeCloseTo(3, 6);
  });

  it('часовая ориентация контура сохраняется (нормаль треугольников −Z)', () => {
    const squareCW: Vec3[] = [
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ];
    const tris = triangulatePolygon3D(squareCW);
    expect(tris).toHaveLength(2);
    // Для CW-контура нормаль треугольников должна смотреть в −Z:
    // cross(b-a, c-a).z < 0
    for (const [a, b, c] of tris) {
      const ux = squareCW[b][0] - squareCW[a][0];
      const uy = squareCW[b][1] - squareCW[a][1];
      const vx = squareCW[c][0] - squareCW[a][0];
      const vy = squareCW[c][1] - squareCW[a][1];
      expect(ux * vy - uy * vx).toBeLessThan(0);
    }
  });

  it('полигон в плоскости, отличной от XY, триангулируется корректно', () => {
    // Квад в плоскости XZ (нормаль −Y при порядке обхода против часовой сверху)
    const quad: Vec3[] = [
      [0, 0, 0],
      [0, 0, 1],
      [1, 0, 1],
      [1, 0, 0],
    ];
    const tris = triangulatePolygon3D(quad);
    expect(tris).toHaveLength(2);
    const total = tris.reduce((s, [a, b, c]) => s + triangleArea(quad[a], quad[b], quad[c]), 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('менее 3 вершин — Error', () => {
    expect(() => triangulatePolygon3D([[0, 0, 0], [1, 0, 0]])).toThrowError(/≥3 vertices/);
  });

  it('вырожденный полигон (3 коллинейные вершины) — Error', () => {
    const line: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ];
    expect(() => triangulatePolygon3D(line)).toThrowError(/degenerate/);
  });

  it('неплоский контур без fallbackFan — Error «no ear found»', () => {
    // Реальный кейс: ребро куба между перпендикулярными гранями после
    // первого dissolve (v0,v1,v2 в плоскости y=0.5, v3 вне её)
    const quad: Vec3[] = [
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ];
    expect(() => triangulatePolygon3D(quad)).toThrowError(/no ear found/);
  });

  it('неплоский контур с fallbackFan — n-2 треугольника, winding сохранён', () => {
    const quad: Vec3[] = [
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ];
    const tris = triangulatePolygon3D(quad, undefined, { fallbackFan: true });
    // Веер от первой вершины кольца: [0,1,2], [0,2,3]
    expect(tris).toEqual([
      [0, 1, 2],
      [0, 2, 3],
    ]);
  });

  it('forbiddenPairs: ухо с запрещённой диагональю пропускается, берётся другая диагональ', () => {
    const square: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    // Без ограничений ухо при вершине 0 создаёт диагональ (1,3)
    const defaultTris = triangulatePolygon3D(square);
    expect(defaultTris).toEqual([
      [3, 0, 1],
      [1, 2, 3],
    ]);
    // Запрет (1,3) → триангуляция по другой диагонали (0,2)
    const tris = triangulatePolygon3D(square, undefined, {
      forbiddenPairs: new Set(['1-3']),
    });
    expect(tris).toEqual([
      [0, 1, 2],
      [0, 2, 3],
    ]);
  });

  it('forbiddenPairs: обе диагонали запрещены, без fallbackFan — Error «no ear found»', () => {
    const square: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    expect(() =>
      triangulatePolygon3D(square, undefined, {
        forbiddenPairs: new Set(['0-2', '1-3']),
      }),
    ).toThrowError(/no ear found/);
  });

  it('forbiddenPairs: обе диагонали запрещены, с fallbackFan — Error о невозможности триангуляции', () => {
    const square: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    expect(() =>
      triangulatePolygon3D(square, undefined, {
        fallbackFan: true,
        forbiddenPairs: new Set(['0-2', '1-3']),
      }),
    ).toThrowError(/recreating a dissolved edge/);
  });

  it('fallbackFan + forbiddenPairs: вершина веера не создаёт запрещённых рёбер', () => {
    // Неплоский квад куба: веер от вершины 0 создаёт ребро (0,2) — запрещено;
    // веер переезжает на вершину 1
    const quad: Vec3[] = [
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ];
    const tris = triangulatePolygon3D(quad, undefined, {
      fallbackFan: true,
      forbiddenPairs: new Set(['0-2']),
    });
    expect(tris).toEqual([
      [1, 2, 3],
      [1, 3, 0],
    ]);
  });
});