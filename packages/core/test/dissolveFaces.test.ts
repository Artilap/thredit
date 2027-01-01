import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import { createSphereMesh } from '../src/createPrimitiveMeshes';
import type { EditableMesh } from '../src/mesh';
import { extractEdges } from '../src/topology/edges';
import { dissolveFaces } from '../src/topology/dissolveFaces';
import { computeFaceNormal, triangleArea } from '../src/topology/helpers';
import { buildVertexWeldMap } from '../src/topology/weldVertices';

function faceCount(mesh: EditableMesh): number {
  return mesh.positions.length / 9;
}

/** Все рёбра manifold (ровно 2 грани) — поверхность замкнута, дыр нет */
function isClosed(mesh: EditableMesh): boolean {
  const table = extractEdges(mesh, buildVertexWeldMap(mesh.positions));
  for (const edge of table.edges.values()) {
    if (edge.faces.length !== 2) return false;
  }
  return true;
}

/** Все нормали направлены от центра (меш — звезда с центром в origin) */
function allNormalsOutward(mesh: EditableMesh): boolean {
  const count = faceCount(mesh);
  for (let face = 0; face < count; face++) {
    const n = computeFaceNormal(mesh.positions, face);
    const cx =
      (mesh.positions[face * 9] + mesh.positions[face * 9 + 3] + mesh.positions[face * 9 + 6]) / 3;
    const cy =
      (mesh.positions[face * 9 + 1] + mesh.positions[face * 9 + 4] + mesh.positions[face * 9 + 7]) /
      3;
    const cz =
      (mesh.positions[face * 9 + 2] + mesh.positions[face * 9 + 5] + mesh.positions[face * 9 + 8]) /
      3;
    if (n[0] * cx + n[1] * cy + n[2] * cz <= 0) return false;
  }
  return true;
}

/** Нет вырожденных (нулевеплощадных) треугольников */
function hasNoDegenerateTriangles(mesh: EditableMesh): boolean {
  const count = faceCount(mesh);
  for (let face = 0; face < count; face++) {
    const area = triangleArea(
      [mesh.positions[face * 9], mesh.positions[face * 9 + 1], mesh.positions[face * 9 + 2]],
      [mesh.positions[face * 9 + 3], mesh.positions[face * 9 + 4], mesh.positions[face * 9 + 5]],
      [mesh.positions[face * 9 + 6], mesh.positions[face * 9 + 7], mesh.positions[face * 9 + 8]],
    );
    if (area < 1e-9) return false;
  }
  return true;
}

/** Полоса граней у верхнего полюса сферы (первые N треугольников) */
function poleStrip(count: number): Set<number> {
  const selection = new Set<number>();
  for (let i = 0; i < count; i++) selection.add(i);
  return selection;
}

/**
 * Полоса квадов от полюса до полюса (одна «меридиональная» колонка):
 * неплоский контур-«банан», ломавший старую триангуляцию.
 *
 * Топология сферы (segments=16, rings=12): веер полюса — 16 треугольников,
 * каждый quad-кольцо — 32 треугольника (16 квадов), нижний веер — 16.
 */
function poleToPoleStrip(segments: number, rings: number): Set<number> {
  const perRing = segments * 2;
  const strip = new Set<number>([0]);
  for (let r = 1; r <= rings - 2; r++) {
    const start = segments + (r - 1) * perRing;
    strip.add(start);
    strip.add(start + 1);
  }
  strip.add(segments + (rings - 2) * perRing); // нижний веер, та же колонка
  return strip;
}

/** 2×2 квада вокруг вершины первого кольца сферы */
function patch2x2(segments: number): Set<number> {
  const s2 = segments * 2;
  return new Set<number>([s2, s2 + 1, s2 + 2, s2 + 3, s2 * 2, s2 * 2 + 1, s2 * 2 + 2, s2 * 2 + 3]);
}

describe('dissolveFaces', () => {
  it('куб: растворение одной стороны (2 треугольника) — поверхность замкнута, число граней не меняется', () => {
    const mesh = createCubeMesh(1);
    const result = dissolveFaces(mesh, new Set([0, 1]));
    expect(faceCount(result)).toBe(12);
    expect(isClosed(result)).toBe(true);
    expect(allNormalsOutward(result)).toBe(true);
  });

  it('куб: растворение двух смежных сторон — n-гон, поверхность замкнута, без вырожденных', () => {
    const mesh = createCubeMesh(1);
    const table = extractEdges(mesh, buildVertexWeldMap(mesh.positions));
    expect(table.quadMate[0]).toBe(1);
    // Грань соседней стороны: общее ребро с гранью 0, не quadMate
    const sharedEdge = table.faceEdges[0].find(
      (k) => table.edges.get(k)!.faces.length === 2 && !k.includes('DIAG'),
    )!;
    const neighbor = table.edges
      .get(sharedEdge)!
      .faces.find((ref) => ref.faceIndex !== 0 && ref.faceIndex !== 1)!.faceIndex;
    const selection = new Set([0, 1, neighbor, table.quadMate[neighbor]]);
    const result = dissolveFaces(mesh, selection);
    // 12 - 4 (две стороны) + 4 (шестиугольник контура) = 12
    expect(faceCount(result)).toBe(12);
    expect(isClosed(result)).toBe(true);
    expect(allNormalsOutward(result)).toBe(true);
    expect(hasNoDegenerateTriangles(result)).toBe(true);
  });

  it('сфера: растворение сектора веера у полюса — «чёрной дыры» нет, поверхность замкнута', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    const before = faceCount(mesh); // 352
    const result = dissolveFaces(mesh, poleStrip(8));
    // Контур сектора (10-угольник) может ретриангулироваться в то же
    // число треугольников — важно не число граней, а замкнутость
    expect(faceCount(result)).toBeLessThanOrEqual(before);
    expect(isClosed(result)).toBe(true);
    expect(allNormalsOutward(result)).toBe(true);
    expect(hasNoDegenerateTriangles(result)).toBe(true);
  });

  it('сфера: полный веер полюса сливается — логических вершин меньше', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    const logicalBefore = buildVertexWeldMap(mesh.positions).logicalCount;
    const result = dissolveFaces(mesh, poleStrip(16));
    const logicalAfter = buildVertexWeldMap(result.positions).logicalCount;
    expect(logicalAfter).toBeLessThan(logicalBefore);
  });

  it('сфера: полоса квадов от полюса до полюса — неплоский контур, поверхность замкнута', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    const result = dissolveFaces(mesh, poleToPoleStrip(16, 12));
    expect(faceCount(result)).toBe(faceCount(mesh)); // 352 -> 352
    expect(isClosed(result)).toBe(true);
    expect(allNormalsOutward(result)).toBe(true);
    expect(hasNoDegenerateTriangles(result)).toBe(true);
  });

  it('сфера: полный веер полюса (16 треугольников) — поверхность замкнута', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    const result = dissolveFaces(mesh, poleStrip(16));
    expect(faceCount(result)).toBe(faceCount(mesh) - 2); // 352 -> 350
    expect(isClosed(result)).toBe(true);
    expect(allNormalsOutward(result)).toBe(true);
  });

  it('сфера: патч 2×2 квада вокруг вершины кольца — поверхность замкнута', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    const result = dissolveFaces(mesh, patch2x2(16));
    expect(faceCount(result)).toBe(faceCount(mesh) - 2); // 352 -> 350
    expect(isClosed(result)).toBe(true);
    expect(allNormalsOutward(result)).toBe(true);
    expect(hasNoDegenerateTriangles(result)).toBe(true);
  });

  it('куб: растворение стороны 0,1 вместе с каждой из остальных сторон — замкнуто', () => {
    for (const b0 of [2, 4, 6, 8, 10]) {
      const mesh = createCubeMesh(1);
      const selection = new Set([0, 1, b0, b0 + 1]);
      const result = dissolveFaces(mesh, selection);
      expect(faceCount(result), `side pair ${b0}`).toBe(12);
      expect(isClosed(result), `side pair ${b0}`).toBe(true);
      expect(allNormalsOutward(result), `side pair ${b0}`).toBe(true);
    }
  });

  it('одиночная изолированная грань — no-op (сливать не с чем, как в Blender)', () => {
    const mesh = createCubeMesh(1);
    // Грань 0: без выделения quadMate (грань 1) у неё нет внутренних рёбер
    expect(dissolveFaces(mesh, new Set([0]))).toBe(mesh);
  });

  it('пустое выделение — no-op', () => {
    const mesh = createCubeMesh(1);
    expect(dissolveFaces(mesh, new Set())).toBe(mesh);
  });

  it('входной меш не мутируется', () => {
    const mesh = createSphereMesh(0.5, 8, 6);
    const before = Float32Array.from(mesh.positions);
    dissolveFaces(mesh, poleStrip(4));
    expect(mesh.positions).toEqual(before);
    expect(faceCount(mesh)).toBe(before.length / 9);
  });

  it('материалы региона и нетронутых граней переиндексируются', () => {
    const mesh = createCubeMesh(1);
    mesh.faceMaterials.set(0, { color: '#ff0000' });
    mesh.faceMaterials.set(2, { color: '#00ff00' });
    const result = dissolveFaces(mesh, new Set([0, 1]));
    const values = [...result.faceMaterials.values()];
    expect(values).toContainEqual({ color: '#ff0000' });
    expect(values).toContainEqual({ color: '#00ff00' });
    // Различных материалов ровно два (красный дублируется на треугольниках региона)
    expect(new Set(values.map((v) => v.color)).size).toBe(2);
    // Зелёный материал остаётся ровно на одной грани
    expect(values.filter((v) => v.color === '#00ff00')).toHaveLength(1);
  });

  it('colors и uvs переносятся в новый меш', () => {
    const mesh = createCubeMesh(1);
    mesh.colors = new Float32Array(mesh.positions.length).fill(0.25);
    mesh.uvs = new Float32Array((mesh.positions.length / 3) * 2).fill(0.5);
    const result = dissolveFaces(mesh, new Set([0, 1]));
    expect(result.colors).not.toBeNull();
    expect(result.colors!.length).toBe(result.positions.length);
    expect(result.uvs!.length).toBe((result.positions.length / 3) * 2);
  });

  it('индексы вне диапазона — ошибка', () => {
    const mesh = createCubeMesh(1);
    expect(() => dissolveFaces(mesh, new Set([99]))).toThrowError(/\[thredit\]/);
  });
});

