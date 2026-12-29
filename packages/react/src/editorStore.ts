import { createStore, type StoreApi } from 'zustand/vanilla';
import type { EditableMesh, SelectionState } from '@thredit/core';

/** Режим по умолчанию — 'face' (решение этапа 2: без переключения режимов) */
export const EMPTY_SELECTION: SelectionState = {
  mode: 'face',
  selectedFaces: new Set(),
  selectedEdges: new Set(),
  selectedVertices: new Set(),
};

export interface EditorState {
  mesh: EditableMesh | null;
  selection: SelectionState;
  /** Активна рамка выделения (B); снимается после применения или Esc */
  boxSelectActive: boolean;
  setMesh: (mesh: EditableMesh | null) => void;
  setSelection: (selection: SelectionState) => void;
  setBoxSelectActive: (active: boolean) => void;
}

export type EditorStore = StoreApi<EditorState>;

export function createEditorStore(mesh: EditableMesh | null = null): EditorStore {
  return createStore<EditorState>((set) => ({
    mesh,
    selection: EMPTY_SELECTION,
    boxSelectActive: false,
    setMesh: (mesh) => set({ mesh }),
    setSelection: (selection) => set({ selection }),
    setBoxSelectActive: (boxSelectActive) => set({ boxSelectActive }),
  }));
}
