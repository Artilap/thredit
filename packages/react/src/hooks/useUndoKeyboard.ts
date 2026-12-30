import { useEffect } from 'react';
import { useEditorStoreApi } from '../MeshEditorProvider';

/**
 * Undo/Redo буфера позиций (этап 3): Ctrl/Cmd+Z — откат, Ctrl/Cmd+Shift+Z —
 * повтор. Работает и на Windows (Ctrl), и на Mac (Cmd). Снимки меша
 * складываются в editorStore при подтверждённых коммитах setMesh.
 */
export function useUndoKeyboard() {
  const editorStore = useEditorStoreApi();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      if (event.shiftKey) {
        editorStore.getState().redo();
      } else {
        editorStore.getState().undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorStore]);
}
