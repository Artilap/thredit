import { useCallback, useEffect } from 'react';
import { deleteFaces, dissolveEdges, emptySelection } from '@thredit/core';
import { useEditorStoreApi } from '../MeshEditorProvider';
import { useTransformStoreApi } from '../transform/TransformStoreContext';

/**
 * Клавиша X — раскладко-независимая проверка события клавиатуры.
 * Работает на любой раскладке (в т.ч. кириллица) на Windows и Mac.
 */
function isDeleteKey(event: KeyboardEvent): boolean {
  return event.code === 'KeyX';
}

/** Фокус в поле ввода — клавиатурные шорткаты редактора не работают */
function isTypingTarget(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return Boolean(
    target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable),
  );
}

/**
 * Топологические операции удаления (этап 4):
 *  - X в режиме граней — удалить выделенные грани (deleteFaces из core);
 *  - X в режиме рёбер — dissolve выбранных рёбер (dissolveEdges из core):
 *    смежные грани сливаются, граничный контур ретриангулируется. Каскад
 *    в стиле Blender (use_verts по умолчанию): вершины-концы растворённых
 *    внутренних рёбер растворяются тоже — фигура меняется, а не только
 *    диагональ (см. dissolveCascade.ts в core).
 *
 * После операции индексы граней смещаются, поэтому выделение сбрасывается.
 * Снимок в undo записывается автоматически: setMesh пушит предыдущий меш
 * в undoStack (см. editorStore). Возвращает API операций для UI-кнопок.
 */
export function useDeleteOperation(): {
  deleteSelectedFaces: () => void;
  deleteSelectedEdges: () => void;
} {
  const store = useEditorStoreApi();
  const transformStore = useTransformStoreApi();

  const deleteSelectedFaces = useCallback(() => {
    const state = store.getState();
    const { mesh, selection } = state;
    if (!mesh || selection.mode !== 'face' || selection.selectedFaces.size === 0) {
      return;
    }
    try {
      const next = deleteFaces(mesh, new Set(selection.selectedFaces));
      // Через setMesh (не setState): setMesh пушит снимок предыдущего
      // меша в undoStack — иначе Ctrl+Z не отменит операцию.
      store.getState().setMesh(next);
      store.setState({ selection: emptySelection('face') });
    } catch (error) {
      console.error('[thredit] deleteSelectedFaces failed', error);
    }
  }, [store]);

  const deleteSelectedEdges = useCallback(() => {
    const state = store.getState();
    const { mesh, selection } = state;
    if (!mesh || selection.mode !== 'edge' || selection.selectedEdges.size === 0) {
      return;
    }
    try {
      const next = dissolveEdges(mesh, selection.selectedEdges);
      // No-op (граничные рёбра / замкнутые регионы) — состояние не меняем,
      // чтобы не писать лишний undo-снимок и не сбрасывать выделение.
      if (next === mesh) return;
      // Ключи рёбер после dissolve недействительны — выделение сбрасывается.
      // Через setMesh (не setState): setMesh пушит снимок предыдущего
      // меша в undoStack — иначе Ctrl+Z не отменит операцию.
      store.getState().setMesh(next);
      store.setState({ selection: emptySelection('edge') });
    } catch (error) {
      // Non-manifold рёбра и неизвестные ключи — Error из core.
      console.error('[thredit] deleteSelectedEdges failed', error);
    }
  }, [store]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isDeleteKey(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event)) return;
      if (transformStore.getState().isModal) return; // идёт модальная операция
      event.preventDefault();
      const mode = store.getState().selection.mode;
      if (mode === 'face') deleteSelectedFaces();
      else if (mode === 'edge') deleteSelectedEdges();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store, transformStore, deleteSelectedFaces, deleteSelectedEdges]);

  return { deleteSelectedFaces, deleteSelectedEdges };
}