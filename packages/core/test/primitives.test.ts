import { describe, expect, it } from 'vitest';
import {
  createConeMesh,
  createCylinderMesh,
  createSphereMesh,
} from '../src/createPrimitiveMeshes';
import { createCubeMesh } from '../src/createCubeMesh';
import { buildVertexWeldMap } from '../src/topology/weldVertices';
import { extractEdges } from '../src/topology/edges';

/** Сетка сферы widthSegments × heightSegments: 2 полюсных ряда по треугольнику + средние ряды по два треугольника */
function sphereTriangleCount(widthSegments: number, heightSegments: number): number {
  return widthSegments * (heightSegments - 2) * 2 + 2 * widthSegments;
}

describe('createSphereMesh', () => {
  it('создаёт неиндексированную сетку с ожидаемым числом треугольников', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    expect(mesh.positions.length / 9).toBe(sphereTriangleCount(16, 12));
  });

  it('топология корректна (weld-карта и рёбра извлекаются)', () => {
    const mesh = createSphereMesh(0.5, 16, 12);
    const weld = buildVertexWeldMap(mesh.positions);
    const table = extractEdges(mesh, weld);
    expect(weld.logicalCount).toBeGreaterThan(0);
    expect(table.edges.size).toBeGreaterThan(0);
  });

  it('вершины лежат на сфере заданного радиуса', () => {
    const radius = 0.5;
    const mesh = createSphereMesh(radius, 8, 6);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const len = Math.hypot(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]);
      expect(len).toBeCloseTo(radius, 5);
    }
  });
});

describe('createConeMesh', () => {
  it('создаёт 3R треугольников (боковая поверхность + веер основания)', () => {
    const radialSegments = 16;
    const mesh = createConeMesh(0.5, 1, radialSegments);
    expect(mesh.positions.length / 9).toBe(3 * radialSegments);
  });

  it('апекс конуса сходится в одну точку после weld', () => {
    const mesh = createConeMesh(0.5, 1, 16);
    const weld = buildVertexWeldMap(mesh.positions);
    // 16 вершин основания + 1 центр основания + 1 апекс (копии сварены по координатам)
    expect(weld.logicalCount).toBe(18);
  });
});

describe('createCylinderMesh', () => {
  it('создаёт 4R треугольников (боковина + две крышки)', () => {
    const radialSegments = 16;
    const mesh = createCylinderMesh(0.5, 1, radialSegments);
    expect(mesh.positions.length / 9).toBe(4 * radialSegments);
  });

  it('радиус вершин боковой поверхности совпадает с заданным', () => {
    const radius = 0.5;
    const height = 1;
    const mesh = createCylinderMesh(radius, height, 8);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const radial = Math.hypot(mesh.positions[i], mesh.positions[i + 2]);
      // центры крышек лежат на оси Y — пропускаем их
      if (radial < 1e-6) continue;
      expect(radial).toBeCloseTo(radius, 5);
      expect(Math.abs(mesh.positions[i + 1])).toBeLessThanOrEqual(height / 2 + 1e-6);
    }
  });
});

describe('формат EditableMesh у всех примитивов', () => {
  it('faceMaterials пуст, colors/uvs заполнены согласованно', () => {
    const meshes = [
      createCubeMesh(1),
      createSphereMesh(0.5, 8, 6),
      createConeMesh(0.5, 1, 8),
      createCylinderMesh(0.5, 1, 8),
    ];
    for (const mesh of meshes) {
      expect(mesh.id).toMatch(/^mesh-\d+$/);
      expect(mesh.faceMaterials.size).toBe(0);
      expect(mesh.positions.length % 9).toBe(0);
      if (mesh.uvs) {
        expect(mesh.uvs.length / 2).toBe(mesh.positions.length / 3);
      }
    }
  });
});
