import { createStore, type StoreApi } from 'zustand/vanilla';
import type { EditableMesh, SelectionState } from '@thredit/core';

/** Режим по умолчанию — 'face' (решение этапа 2: без переключения режимов) */
export const EMPTY_SELECTION: SelectionState = {
  mode: 'face',
  selectedFaces: new Set(),
  selectedEdges: new Set(),
  selectedVertices: new Set(),
};

/** Максимальная глубина истории undo (этап 3; этап 6 заменит на zundo) */
export const UNDO_DEPTH = 50;

export interface EditorState {
  mesh: EditableMesh | null;
  selection: SelectionState;
  /** Стек снимков мешей для undo (последний — самый свежий) */
  undoStack: EditableMesh[];
  /** Стек отменённых операций для redo */
  redoStack: EditableMesh[];
  setMesh: (mesh: EditableMesh | null) => void;
  setSelection: (selection: SelectionState) => void;
  /** Откат к предыдущему снимку меша (ничего не делает при пустом стеке) */
  undo: () => void;
  /** Повтор отменённой операции */
  redo: () => void;
}

export type EditorStore = StoreApi<EditorState>;

export function createEditorStore(mesh: EditableMesh | null = null): EditorStore {
  return createStore<EditorState>((set, get) => ({
    mesh,
    selection: EMPTY_SELECTION,
    undoStack: [],
    redoStack: [],
    setMesh: (next) => {
      const { mesh: current, undoStack } = get();
      // Превью и идемпотентные коммиты не попадают в историю
      if (!next || !current || next === current) {
        set({ mesh: next });
        return;
      }
      const pushed = [...undoStack, current];
      if (pushed.length > UNDO_DEPTH) pushed.shift();
      set({ mesh: next, undoStack: pushed, redoStack: [] });
    },
    setSelection: (selection) => set({ selection }),
    undo: () => {
      const { mesh, undoStack, redoStack } = get();
      const previous = undoStack[undoStack.length - 1];
      if (!previous) return;
      set({
        mesh: previous,
        undoStack: undoStack.slice(0, -1),
        redoStack: mesh ? [...redoStack, mesh] : redoStack,
      });
    },
    redo: () => {
      const { mesh, undoStack, redoStack } = get();
      const next = redoStack[redoStack.length - 1];
      if (!next) return;
      set({
        mesh: next,
        redoStack: redoStack.slice(0, -1),
        undoStack: mesh ? [...undoStack, mesh] : undoStack,
      });
    },
  }));
}
