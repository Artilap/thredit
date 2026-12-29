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
  setMesh: (mesh: EditableMesh | null) => void;
  setSelection: (selection: SelectionState) => void;
}

export type EditorStore = StoreApi<EditorState>;

export function createEditorStore(mesh: EditableMesh | null = null): EditorStore {
  return createStore<EditorState>((set) => ({
    mesh,
    selection: EMPTY_SELECTION,
    setMesh: (mesh) => set({ mesh }),
    setSelection: (selection) => set({ selection }),
  }));
}
