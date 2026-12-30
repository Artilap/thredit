/**
 * Удаление граней (этап 4, X в режиме граней).
 *
 * В неиндексированной геометрии удаление грани — это удаление её трёх
 * физических вершин (9 float positions). Копии общих логических вершин
 * в других гранях не затрагиваются. Операция чистая: входной меш не
 * мутируется, возвращается новый EditableMesh с переиндексированными
 * faceMaterials (последующие грани сдвигаются).
 */
import type { EditableMesh, FaceMaterial } from '../mesh';

/**
 * Удаляет грани с индексами из faceIndices.
 * Грани, не входящие в выделение, копируются без изменений.
 * Если удаляются все грани — возвращается пустой меш
 * (positions/colors/uvs длины 0, faceMaterials пуст).
 */
export function deleteFaces(
  mesh: EditableMesh,
  faceIndices: Set<number>,
): EditableMesh {
  const faceCount = mesh.positions.length / 9;
  if (mesh.positions.length % 9 !== 0) {
    throw new Error('[thredit] positions length must be a multiple of 9 (3 vertices per face)');
  }
  for (const index of faceIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= faceCount) {
      throw new Error(`[thredit] deleteFaces: face index ${index} out of range (0..${faceCount - 1})`);
    }
  }
  const keepCount = faceCount - faceIndices.size;
  if (keepCount < 0) {
    throw new Error(
      `[thredit] deleteFaces: ${faceIndices.size} indices requested, mesh has ${faceCount} faces`,
    );
  }

  const newPositions = new Float32Array(keepCount * 9);
  const newColors = mesh.colors ? new Float32Array(keepCount * 9) : null;
  const newUvs = mesh.uvs ? new Float32Array(keepCount * 6) : null;
  const newFaceMaterials = new Map<number, FaceMaterial>();

  let writeFace = 0;
  for (let oldFace = 0; oldFace < faceCount; oldFace++) {
    if (faceIndices.has(oldFace)) continue;
    newPositions.set(mesh.positions.subarray(oldFace * 9, oldFace * 9 + 9), writeFace * 9);
    if (newColors && mesh.colors) {
      newColors.set(mesh.colors.subarray(oldFace * 9, oldFace * 9 + 9), writeFace * 9);
    }
    if (newUvs && mesh.uvs) {
      newUvs.set(mesh.uvs.subarray(oldFace * 6, oldFace * 6 + 6), writeFace * 6);
    }
    const material = mesh.faceMaterials.get(oldFace);
    if (material) newFaceMaterials.set(writeFace, material);
    writeFace++;
  }

  return {
    ...mesh,
    positions: newPositions,
    colors: newColors,
    uvs: newUvs,
    faceMaterials: newFaceMaterials,
  };
}