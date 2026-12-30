import { describe, expect, it } from 'vitest';
import { createCubeMesh } from '../src/createCubeMesh';
import type { EditableMesh } from '../src/mesh';
import { deleteFaces } from '../src/topology/delete';
import { buildVertexWeldMap } from '../src/topology/weldVertices';

function setup() {
  const mesh = createCubeMesh(1);
  return mesh;
}

function faceCount(mesh: EditableMesh): number {
  return mesh.positions.length / 9;
}

describe('deleteFaces', () => {
  it('удаляет одну грань куба: 12 → 11, индексы сдвигаются', () => {
    const mesh = setup();
    const result = deleteFaces(mesh, new Set([0]));
    expect(faceCount(result)).toBe(11);
    // Грань, бывшая под индексом 1, теперь под индексом 0
    expect(result.positions.subarray(0, 9)).toEqual(mesh.positions.subarray(9, 18));
  });

  it('удаляет группу граней: 12 → 9', () => {
    const mesh = setup();
    const result = deleteFaces(mesh, new Set([0, 1, 2]));
    expect(faceCount(result)).toBe(9);
    expect(result.positions.subarray(0, 9)).toEqual(mesh.positions.subarray(27, 36));
  });

  it('удаляет все грани — пустой меш без падения', () => {
    const mesh = setup();
    const all = new Set<number>();
    for (let i = 0; i < 12; i++) all.add(i);
    const result = deleteFaces(mesh, all);
    expect(result.positions.length).toBe(0);
    expect(faceCount(result)).toBe(0);
    expect(result.faceMaterials.size).toBe(0);
  });

  it('входной меш не мутируется', () => {
    const mesh = setup();
    const before = Float32Array.from(mesh.positions);
    deleteFaces(mesh, new Set([3, 7]));
    expect(mesh.positions).toEqual(before);
    expect(faceCount(mesh)).toBe(12);
  });

  it('материалы переиндексируются вслед за гранями', () => {
    const mesh = setup();
    mesh.faceMaterials.set(1, { color: '#ff0000' });
    mesh.faceMaterials.set(5, { color: '#00ff00' });
    const result = deleteFaces(mesh, new Set([0]));
    expect(result.faceMaterials.get(0)).toEqual({ color: '#ff0000' });
    expect(result.faceMaterials.get(4)).toEqual({ color: '#00ff00' });
    expect(result.faceMaterials.size).toBe(2);
  });

  it('colors и uvs переиндексируются вместе с позициями', () => {
    const mesh = setup();
    mesh.colors = new Float32Array(mesh.positions.length);
    mesh.uvs = new Float32Array((mesh.positions.length / 3) * 2);
    mesh.colors[9] = 0.5; // первая копия вершины старой грани 1
    const result = deleteFaces(mesh, new Set([0]));
    expect(result.colors).not.toBeNull();
    // Старая грань 1 стала новой гранью 0 — её первый float теперь в индексе 0
    expect(result.colors![0]).toBe(0.5);
    expect(result.colors!.length).toBe(11 * 9);
    expect(result.uvs!.length).toBe(11 * 6);
  });

  it('нетронутая грань с общими логическими вершинами не изменяется', () => {
    const mesh = setup();
    const weld = buildVertexWeldMap(mesh.positions);
    const logicalCountBefore = weld.logicalCount;
    // Удаляем 2 из 12 граней — логических вершин у куба 8, они не исчезают
    const result = deleteFaces(mesh, new Set([10, 11]));
    const weldAfter = buildVertexWeldMap(result.positions);
    expect(weldAfter.logicalCount).toBe(logicalCountBefore);
  });

  it('просит корректный диапазон: удаление несуществующих индексов — ошибка', () => {
    const mesh = setup();
    expect(() => deleteFaces(mesh, new Set([99]))).toThrowError(/\[thredit\]/);
  });
});