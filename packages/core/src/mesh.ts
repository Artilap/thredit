export type EditMode = 'object' | 'vertex' | 'edge' | 'face';

/**
 * Материал, назначенный отдельной грани (faceIndex → FaceMaterial).
 * Полноценная поддержка материалов — этап 5.
 */
export interface FaceMaterial {
  color?: string;
  textureUrl?: string;
}

/**
 * Единый редактируемый формат сетки — неиндексированная геометрия:
 * 3 вершины на треугольную грань, без индексного буфера.
 */
export interface EditableMesh {
  id: string;
  /** 3 float на вершину, 3 вершины на грань */
  positions: Float32Array;
  /** RGB на вершину или null */
  colors: Float32Array | null;
  /** UV на вершину или null */
  uvs: Float32Array | null;
  /** faceIndex → материал грани */
  faceMaterials: Map<number, FaceMaterial>;
}

export interface SelectionState {
  mode: EditMode;
  selectedFaces: Set<number>;
  /** "v1-v2", индексы отсортированы по возрастанию */
  selectedEdges: Set<string>;
  selectedVertices: Set<number>;
}
