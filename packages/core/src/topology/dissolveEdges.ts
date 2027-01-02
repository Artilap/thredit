/**
 * Dissolve рёбер — сборка нового меша (этап 4, слой 2).
 *
 * `dissolveEdges(mesh, edgeKeys, table?, options?)`: растворяет выбранные
 * рёбра — смежные грани сливаются в регионы (buildDissolveRegions),
 * граничный контур каждого региона ретриангулируется (triangulateRegion —
 * дефект-скоринг, как в dissolveFaces), остальные грани переносятся как есть.
 * Иммутабельно: возвращает новый EditableMesh.
 *
 * Каскад (по умолчанию, опция useVerts — семантика Blender use_verts=true):
 * вершины-концы растворённых внутренних рёбер растворяются тоже
 * (buildCascadeEdgeKeys) — веер треугольников вокруг вершины сливается
 * в многоугольник, вершина удаляется. Число граней при этом МЕНЯЕТСЯ
 * (регион из N граней даёт |контур|−2 треугольников). С useVerts:false
 * растворяются только выбранные рёбра: регион из 2 треугольников
 * ретриангулируется строго по ДРУГОЙ диагонали (v3-v4), число граней
 * не меняется.
 *
 * Перенос атрибутов:
 *  - positions/colors/uvs треугольников региона берутся из репрезентативных
 *    копий вершин контура (`DissolveRegion.copyOf`);
 *  - материал всех треугольников региона — материал первой грани региона;
 *  - faceMaterials переиндексируются под новые индексы граней.
 *
 * Семантика Blender (edbm_dissolve_edges_exec):
 *  - регион из 2 треугольников ретриангулируется строго по ДРУГОЙ диагонали
 *    (v3-v4): выбор исходной диагонали (v1-v2) восстановил бы растворённое
 *    ребро — растворение стало бы визуальным no-op;
 *  - non-manifold, граничные и исчезнувшие рёбра пропускаются;
 *  - вырожденный «флаг» (2 зеркальные грани) отбрасывается целиком.
 *
 * No-op (возвращается тот же объект mesh), если выборка пуста, состоит
 * только из пропускаемых рёбер или все регионы замкнуты (пустой контур).
 */
import type { EditableMesh, FaceMaterial } from '../mesh';
import { edgeKey, extractEdges, type EdgeTable } from './edges';
import { buildDissolveRegions, type DissolveRegion } from './dissolve';
import { buildCascadeEdgeKeys, type DissolveEdgesOptions } from './dissolveCascade';
import { pairKey } from './earClip';
import { triangulateRegion } from './regionTriangulation';
import type { Vec3 } from './helpers';

export function dissolveEdges(
  mesh: EditableMesh,
  edgeKeys: Set<string>,
  table: EdgeTable = extractEdges(mesh),
  options: DissolveEdgesOptions = {},
): EditableMesh {
  if (edgeKeys.size === 0) return mesh;
  const effective =
    options.useVerts === false ? new Set(edgeKeys) : buildCascadeEdgeKeys(edgeKeys, table);
  const { regions, droppedFaces } = buildDissolveRegions(mesh, effective, table);
  if (regions.length === 0 && droppedFaces.length === 0) return mesh;

  const dissolved = new Set<number>();
  for (const region of regions) {
    for (const face of region.faces) dissolved.add(face);
  }
  for (const face of droppedFaces) dissolved.add(face);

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
      emitRegion(mesh, region, forbiddenPairsForRegion(effective, table, region), appendCopy, faceMaterials, () => faceIndex++);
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

/**
 * Запрещённые диагонали региона: пары позиций контура, соединяющих концы
 * растворённых рёбер. Триангуляция не должна восстанавливать эти рёбра.
 */
function forbiddenPairsForRegion(
  edgeKeys: Set<string>,
  table: EdgeTable,
  region: DissolveRegion,
): Set<string> {
  const pairs = new Set<string>();
  for (const key of edgeKeys) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    const i = region.loop.indexOf(edge.a);
    if (i < 0) continue;
    const j = region.loop.indexOf(edge.b);
    if (j < 0) continue;
    pairs.add(pairKey(i, j));
  }
  // Существующие рёбра сетки между НЕсоседними вершинами контура — это
  // диагонали transferred-квадов и растворённые внутренние рёбра. Повторное
  // создание такой хорды триангуляцией даёт ребро с 3–4 гранями
  // (не-манифолд, T-junction) — запрещаем.
  const n = region.loop.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (table.edges.has(edgeKey(region.loop[i], region.loop[j]))) {
        pairs.add(pairKey(i, j));
      }
    }
  }
  return pairs;
}

/** Ретриангулирует контур региона и добавляет треугольники в выходные буферы */
function emitRegion(
  mesh: EditableMesh,
  region: DissolveRegion,
  forbidden: Set<string>,
  appendCopy: (copy: number) => void,
  faceMaterials: Map<number, FaceMaterial>,
  nextFaceIndex: () => number,
): void {
  const corners: Vec3[] = region.copyOf.map((copy) => [
    mesh.positions[copy * 3],
    mesh.positions[copy * 3 + 1],
    mesh.positions[copy * 3 + 2],
  ]);
  const emit = (triangles: Array<[number, number, number]>): void => {
    const material = mesh.faceMaterials.get(region.faces[0]);
    for (const [a, b, c] of triangles) {
      appendCopy(region.copyOf[a]);
      appendCopy(region.copyOf[b]);
      appendCopy(region.copyOf[c]);
      if (material) faceMaterials.set(nextFaceIndex(), material);
      else nextFaceIndex();
    }
  };

  // Квад из двух треугольников: растворённое ребро — ровно одна из двух
  // диагоналей (v1-v2). Blender-семантика: триангулировать строго по ДРУГОЙ
  // диагонали (v3-v4) — выбор исходной восстановил бы растворённое ребро
  // (визуальный no-op). Winding сохраняется: треугольники — подпоследователь-
  // ности цикла контура. Ветка обрабатывает и неплоские квады (fan fallback
  // здесь не нужен — явная диагональ не зависит от проекции).
  if (region.faces.length === 2 && corners.length === 4) {
    if (forbidden.has(pairKey(0, 2))) {
      emit([
        [0, 1, 3],
        [1, 2, 3],
      ]);
      return;
    }
    if (forbidden.has(pairKey(1, 3))) {
      emit([
        [0, 1, 2],
        [0, 2, 3],
      ]);
      return;
    }
  }
  // Общий триангулятор регионов (как в dissolveFaces): ear clipping в
  // нескольких плоскостях проекции + веера, победитель — по дефектам в 3D
  // (вырожденные треугольники, перекрытия, нормали внутрь), перевёрнутые
  // разворачиваются. Контур у полюса сферы — неплоская «звезда»: без
  // дефект-скоринга fallbackFan резал поверхность внутрь (баг dissolve
  // рёбер «до оси сферы»). forbiddenPairs — не восстанавливать растворённые
  // рёбра региона.
  emit(triangulateRegion(mesh, region, corners, { forbiddenPairs: forbidden }));
}