/**
 * Dissolve рёбер — сборка нового меша (этап 4, слой 2).
 *
 * `dissolveEdges(mesh, edgeKeys)`: растворяет выбранные рёбра — смежные
 * грани сливаются в регионы (buildDissolveRegions), граничный контур
 * каждого региона ретриангулируется (triangulatePolygon3D), остальные
 * грани переносятся как есть. Иммутабельно: возвращает новый EditableMesh.
 *
 * Перенос атрибутов:
 *  - positions/colors/uvs треугольников региона берутся из репрезентативных
 *    копий вершин контура (`DissolveRegion.copyOf`);
 *  - материал всех треугольников региона — материал первой грани региона;
 *  - faceMaterials переиндексируются под новые индексы граней.
 *
 * No-op (возвращается тот же объект mesh), если выборка пуста, состоит
 * только из граничных рёбер или все регионы замкнуты (пустой контур).
 */
import type { EditableMesh, FaceMaterial } from '../mesh';
import { extractEdges, type EdgeTable } from './edges';
import { buildDissolveRegions, type DissolveRegion } from './dissolve';
import { triangulatePolygon3D } from './earClip';
import type { Vec3 } from './helpers';

export function dissolveEdges(
  mesh: EditableMesh,
  edgeKeys: Set<string>,
  table: EdgeTable = extractEdges(mesh),
): EditableMesh {
  if (edgeKeys.size === 0) return mesh;
  const regions = buildDissolveRegions(mesh, edgeKeys, table);
  if (regions.length === 0) return mesh;

  const dissolved = new Set<number>();
  for (const region of regions) {
    for (const face of region.faces) dissolved.add(face);
  }

  const hasColors = mesh.colors !== null;
  const hasUvs = mesh.uvs !== null;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const faceMaterials = new Map<number, FaceMaterial>();
  let faceIndex = 0;

  /** Добавляет копию вершины (3 float) во все активные атрибуты */
  const appendCopy = (copy: number): void => {
    positions.push(
      mesh.positions[copy * 3],
      mesh.positions[copy * 3 + 1],
      mesh.positions[copy * 3 + 2],
    );
    if (hasColors && mesh.colors) {
      colors.push(
        mesh.colors[copy * 3],
        mesh.colors[copy * 3 + 1],
        mesh.colors[copy * 3 + 2],
      );
    }
    if (hasUvs && mesh.uvs) {
      uvs.push(mesh.uvs[copy * 2], mesh.uvs[copy * 2 + 1]);
    }
  };

  const appendFace = (face: number): void => {
    for (let slot = 0; slot < 3; slot++) appendCopy(face * 3 + slot);
    const material = mesh.faceMaterials.get(face);
    if (material) faceMaterials.set(faceIndex, material);
    faceIndex++;
  };

  let regionCursor = 0;
  const faceCount = mesh.positions.length / 9;
  for (let face = 0; face < faceCount; face++) {
    if (!dissolved.has(face)) {
      appendFace(face);
      continue;
    }
    // Достигнув первой грани региона, эмитим его ретриангуляцию
    const region: DissolveRegion | undefined = regions[regionCursor];
    if (region && region.faces[0] === face) {
      regionCursor++;
      emitRegion(mesh, region, appendCopy, faceMaterials, () => faceIndex++);
    }
  }

  return {
    id: mesh.id,
    positions: new Float32Array(positions),
    colors: hasColors ? new Float32Array(colors) : null,
    uvs: hasUvs ? new Float32Array(uvs) : null,
    faceMaterials,
  };
}

/** Ретриангулирует контур региона и добавляет треугольники в выходные буферы */
function emitRegion(
  mesh: EditableMesh,
  region: DissolveRegion,
  appendCopy: (copy: number) => void,
  faceMaterials: Map<number, FaceMaterial>,
  nextFaceIndex: () => number,
): void {
  const corners: Vec3[] = region.copyOf.map((copy) => [
    mesh.positions[copy * 3],
    mesh.positions[copy * 3 + 1],
    mesh.positions[copy * 3 + 2],
  ]);
  const triangles = triangulatePolygon3D(corners);
  const material = mesh.faceMaterials.get(region.faces[0]);
  for (const [a, b, c] of triangles) {
    appendCopy(region.copyOf[a]);
    appendCopy(region.copyOf[b]);
    appendCopy(region.copyOf[c]);
    if (material) faceMaterials.set(nextFaceIndex(), material);
    else nextFaceIndex();
  }
}