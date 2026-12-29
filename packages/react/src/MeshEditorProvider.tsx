import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { EditableMesh } from '@thredit/core';
import { createEditorStore, type EditorState, type EditorStore } from './editorStore';
import { GizmoStoreProvider } from './gizmo';

const EditorStoreContext = createContext<EditorStore | null>(null);

interface MeshEditorProviderProps {
  mesh: EditableMesh | null;
  children: ReactNode;
}

/**
 * Создаёт изолированный zustand-стор редактора и делает его доступным
 * вложенным компонентам через контекст — каждый экземпляр <MeshEditor />
 * получает собственное состояние.
 */
export function MeshEditorProvider({ mesh, children }: MeshEditorProviderProps) {
  const store = useMemo(() => createEditorStore(mesh), [mesh]);
  return (
    <EditorStoreContext.Provider value={store}>
      <GizmoStoreProvider>{children}</GizmoStoreProvider>
    </EditorStoreContext.Provider>
  );
}

export function useEditorStore<T>(selector: (state: EditorState) => T): T {
  const store = useContext(EditorStoreContext);
  if (!store) {
    throw new Error('[thredit] useEditorStore must be used inside <MeshEditorProvider>');
  }
  return useStore(store, selector);
}
