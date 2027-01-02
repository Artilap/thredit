/**
 * Dissolve граней (этап 4, X в режиме граней; поведение Blender
 * «Dissolve Faces»): выделенные грани не удаляются с образованием дыры,
 * а сливаются в n-гоны — по одному на каждую компоненту связности
 * выделения (связность по общим рёбрам). Граничный контур региона
 * ретриангулируется, поэтому ЗАМКНУТАЯ поверхность (сфера, куб)
 * остаётся замкнутой — «чёрная дыра» (просвет насквозь) не образуется.
 *
 * Реализация поверх машины dissolve рёбер:
 *  - растворяются только ВНУТРЕННИЕ рёбра выделения (оба инцидента —
 *    выделенные грани, `buildDissolveRegions`). Граничные рёбра выделения
 *    (второй инцидент вне выделения) остаются контуром региона;
 *  - компонента из одной грани не имеет внутренних рёбер — остаётся
 *    без изменений (no-op, как в Blender: сливать не с чем);
 *  - ретриангуляция контура: пробуется ear clipping, затем веера от всех
 *    вершин контура; лучшая триангуляция выбирается по числу дефектов —
 *    вырожденные треугольники, перекрытия (сегмент используется больше
 *    двух треугольников региона) и треугольники, нормаль которых смотрит
 *    ВНУТРЬ относительно ближайшей исходной грани региона;
 *  - остаточно перевёрнутые треугольники разворачиваются (иначе невидимые
 *    из-за backface culling грани выглядели бы как дыра);
 *  - материал треугольников региона — материал первой грани региона;
 *    атрибуты (positions/colors/uvs) берутся из репрезентативных копий
 *    вершин контура; faceMaterials переиндексируются.
 *
 * Ограничение v1: регион из ≥3 контуров границы (сложное нетривиальное
 * выделение) не триангулируется — его грани переносятся без изменений
 * (растворение для такого региона — no-op). Регион-«кольцо» (два
 * контура, например полный ряд граней вокруг сферы) заполняется
 * «переправой» между контурами (regionBand.ts).
 */
import type { EditableMesh, FaceMaterial } from '../mesh';
import { extractEdges, type EdgeTable } from './edges';
import { buildDissolveRegions, type DissolveRegion } from './dissolve';
import { triangulateBand } from './regionBand';
import { triangulateRegion } from './regionTriangulation';
import type { Vec3 } from './helpers';

export function dissolveFaces(
  mesh: EditableMesh,
  faceIndices: Set<number>,
  table: EdgeTable = extractEdges(mesh),
): EditableMesh {
  if (faceIndices.size === 0) return mesh;
  const faceCount = mesh.positions.length / 9;
  if (mesh.positions.length % 9 !== 0) {
    throw new Error('[thredit] positions length must be a multiple of 9 (3 vertices per face)');
  }
  for (const index of faceIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= faceCount) {
      throw new Error(`[thredit] dissolveFaces: face index ${index} out of range (0..${faceCount - 1})`);
    }
  }

  // Внутренние рёбра выделения: ОБЕ смежные грани выделены
  const internal = new Set<string>();
  for (const edge of table.edges.values()) {
    if (
      edge.faces.length === 2 &&
      faceIndices.has(edge.faces[0].faceIndex) &&
      faceIndices.has(edge.faces[1].faceIndex)
    ) {
      internal.add(edge.key);
    }
  }
  if (internal.size === 0) return mesh; // одиночные грани — сливать не с чем

  const { regions, droppedFaces } = buildDissolveRegions(mesh, internal, table);
  if (regions.length === 0 && droppedFaces.length === 0) return mesh;

  const dissolved = new Set<number>(droppedFaces);
  for (const region of regions) {
    for (const face of region.faces) dissolved.add(face);
  }
  return assembleMesh(mesh, regions, dissolved);
}

/** Сборка выходного меша: нетронутые грани + треугольники регионов */
function assembleMesh(
  mesh: EditableMesh,
  regions: readonly DissolveRegion[],
  dissolved: ReadonlySet<number>,
): EditableMesh {
  const faceCount = mesh.positions.length / 9;
  const hasColors = mesh.colors !== null;
  const hasUvs = mesh.uvs !== null;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const faceMaterials = new Map<number, FaceMaterial>();
  let outFace = 0;

  const regionStart = new Map<number, DissolveRegion>();
  for (const region of regions) regionStart.set(region.faces[0], region);

  for (let face = 0; face < faceCount; face++) {
    const region = regionStart.get(face);
    if (region) {
      outFace += emitRegion(
        mesh,
        region,
        outFace,
        positions,
        colors,
        uvs,
        faceMaterials,
        hasColors,
        hasUvs,
      );
      continue;
    }
    if (dissolved.has(face)) continue; // регион эмитируется со своей первой грани
    appendCopy(face * 3, mesh, positions, colors, uvs, hasColors, hasUvs);
    appendCopy(face * 3 + 1, mesh, positions, colors, uvs, hasColors, hasUvs);
    appendCopy(face * 3 + 2, mesh, positions, colors, uvs, hasColors, hasUvs);
    const material = mesh.faceMaterials.get(face);
    if (material) faceMaterials.set(outFace, material);
    outFace++;
  }

  return {
    id: mesh.id,
    positions: new Float32Array(positions),
    colors: hasColors ? new Float32Array(colors) : null,
    uvs: hasUvs ? new Float32Array(uvs) : null,
    faceMaterials,
  };
}

const appendCopy = (
  copy: number,
  mesh: EditableMesh,
  positions: number[],
  colors: number[],
  uvs: number[],
  hasColors: boolean,
  hasUvs: boolean,
): void => {
  positions.push(
    mesh.positions[copy * 3],
    mesh.positions[copy * 3 + 1],
    mesh.positions[copy * 3 + 2],
  );
  if (hasColors && mesh.colors) {
    colors.push(mesh.colors[copy * 3], mesh.colors[copy * 3 + 1], mesh.colors[copy * 3 + 2]);
  }
  if (hasUvs && mesh.uvs) {
    uvs.push(mesh.uvs[copy * 2], mesh.uvs[copy * 2 + 1]);
  }
};

/** Треугольники региона с выправленной ориентацией (наружу поверхности) */
function emitRegion(
  mesh: EditableMesh,
  region: DissolveRegion,
  startFace: number,
  positions: number[],
  colors: number[],
  uvs: number[],
  faceMaterials: Map<number, FaceMaterial>,
  hasColors: boolean,
  hasUvs: boolean,
): number {
  // Регион из ≥3 контуров: fallback v1 — перенос исходных граней региона
  // без изменений (внутренние рёбра остаются; меш остаётся валидным)
  if (region.otherLoops.length > 1) {
    let outFace = startFace;
    for (const face of region.faces) {
      for (let slot = 0; slot < 3; slot++) {
        appendCopy(face * 3 + slot, mesh, positions, colors, uvs, hasColors, hasUvs);
      }
      const material = mesh.faceMaterials.get(face);
      if (material) faceMaterials.set(outFace, material);
      outFace++;
    }
    return region.faces.length;
  }

  // Плоский (односвязный) регион или регион-«кольцо»: вершины всех
  // контуров складываются в один массив, кольцо заполняется «переправой»
  const flatCopyOf = [region.copyOf, ...region.otherLoops.map((l) => l.copyOf)].flat();
  const corners: Vec3[] = flatCopyOf.map((copy) => [
    mesh.positions[copy * 3],
    mesh.positions[copy * 3 + 1],
    mesh.positions[copy * 3 + 2],
  ]);
  const loopA = Array.from({ length: region.copyOf.length }, (_, k) => k);
  const loopB = Array.from(
    { length: flatCopyOf.length - region.copyOf.length },
    (_, k) => region.copyOf.length + k,
  );
  const triangles =
    region.otherLoops.length === 1
      ? triangulateBand(mesh, region, corners, loopA, loopB)
      : triangulateRegion(mesh, region, corners);
  const material = mesh.faceMaterials.get(region.faces[0]);
  let out = startFace;
  for (const [a, b, c] of triangles) {
    for (const corner of [a, b, c]) {
      appendCopy(flatCopyOf[corner], mesh, positions, colors, uvs, hasColors, hasUvs);
    }
    if (material) faceMaterials.set(out, material);
    out++;
  }
  return triangles.length;
}

/**
 * Ретриангуляция контура региона: ear clipping, затем веера от всех
 * вершин. Победитель выбирается по числу дефектов в 3D — см.
 * `regionTriangulation.ts`.
 */
