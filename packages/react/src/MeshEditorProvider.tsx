import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { EditableMesh } from '@thredit/core';
import { createEditorStore, type EditorState, type EditorStore } from './editorStore';
import { GizmoStoreProvider, type GizmoCorner } from './gizmo';
import { TransformStoreProvider } from './transform';

const EditorStoreContext = createContext<EditorStore | null>(null);

interface MeshEditorProviderProps {
  mesh: EditableMesh | null;
  /** Начальный угол вьюпорта для виджета гизмо */
  gizmoCorner?: GizmoCorner;
  children: ReactNode;
}

/**
 * Создаёт изолированный zustand-стор редактора и делает его доступным
 * вложенным компонентам через контекст — каждый экземпляр <MeshEditor />
 * получает собственное состояние.
 */
export function MeshEditorProvider({ mesh, gizmoCorner, children }: MeshEditorProviderProps) {
  const store = useMemo(() => createEditorStore(mesh), [mesh]);
  return (
    <EditorStoreContext.Provider value={store}>
      <GizmoStoreProvider initialCorner={gizmoCorner}>
        <TransformStoreProvider>{children}</TransformStoreProvider>
      </GizmoStoreProvider>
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

/**
 * Доступ к API стора без подписки на рендер — для обработчиков
 * событий (пикинг, клавиатура, рамка), читающих getState().
 */
export function useEditorStoreApi(): EditorStore {
  const store = useContext(EditorStoreContext);
  if (!store) {
    throw new Error('[thredit] useEditorStoreApi must be used inside <MeshEditorProvider>');
  }
  return store;
}
