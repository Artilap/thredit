import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import {
  computeFaceNormal,
  isDegenerateTriangle,
  normalizeVec3,
  signedDistance,
  triangleArea,
} from '../src/topology/helpers';

describe('computeFaceNormal', () => {
  it('нормаль треугольника в плоскости XY направлена по +Z', () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(computeFaceNormal(positions, 0)).toEqual([0, 0, 1]);
  });

  it('нормаль грани куба нормализована и направлена наружу', () => {
    const mesh = createCubeMesh(1);
    // Первые 4 грани BoxGeometry — сторона +X
    const normal = computeFaceNormal(mesh.positions, 0);
    expect(normal[0]).toBeCloseTo(1, 6);
    expect(Math.hypot(...normal)).toBeCloseTo(1, 6);
  });

  it('вырожденная грань даёт нулевую нормаль', () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]);
    expect(computeFaceNormal(positions, 0)).toEqual([0, 0, 0]);
  });
});

describe('signedDistance', () => {
  const plane = { point: [0, 0, 0] as [number, number, number], normal: [1, 0, 0] as [number, number, number] };

  it('точка на плоскости даёт 0', () => {
    expect(signedDistance([0, 5, 5], plane.point, plane.normal)).toBe(0);
  });

  it('знак зависит от стороны плоскости', () => {
    expect(signedDistance([2, 0, 0], plane.point, plane.normal)).toBe(2);
    expect(signedDistance([-3, 0, 0], plane.point, plane.normal)).toBe(-3);
  });
});

describe('triangleArea / isDegenerateTriangle', () => {
  it('площадь единичного прямоугольного треугольника', () => {
    expect(triangleArea([0, 0, 0], [1, 0, 0], [0, 1, 0])).toBeCloseTo(0.5, 9);
  });

  it('коллинейные вершины — вырожденный треугольник', () => {
    expect(isDegenerateTriangle([0, 0, 0], [1, 0, 0], [2, 0, 0])).toBe(true);
    expect(isDegenerateTriangle([0, 0, 0], [1, 0, 0], [0, 1, 0])).toBe(false);
  });
});

describe('normalizeVec3', () => {
  it('нормализует вектор', () => {
    expect(normalizeVec3([0, 0, 5])).toEqual([0, 0, 1]);
  });

  it('нулевой вектор остаётся нулевым', () => {
    expect(normalizeVec3([0, 0, 0])).toEqual([0, 0, 0]);
  });
});