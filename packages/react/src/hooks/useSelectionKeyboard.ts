import { useEffect } from 'react';
import type { EdgeTable, VertexWeldMap } from '@thredit/core';
import { clearSelection, selectAll } from '@thredit/core';
import { useEditorStoreApi } from '../MeshEditorProvider';
import type { MeshTopology } from './usePicking';

/**
 * Клавиатура выделения (этап 2; Tab/1/2/3/G/S/R — этап 3):
 *  A      — выделить всё;
 *  Alt+A  — снять всё;
 *  Esc    — снять выделение.
 * Работает и на Windows, и на Mac (Meta не используется).
 */
export function useSelectionKeyboard(topology: MeshTopology | null): void {
  const store = useEditorStoreApi();

  useEffect(() => {
    if (!topology) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const state = store.getState();
      const key = event.code.startsWith('Key') ? event.code.slice(3).toLowerCase() : event.key.toLowerCase();

      if (key === 'a') {
        event.preventDefault();
        const next = event.altKey
          ? clearSelection(state.selection)
          : selectAll(state.selection, topology.table, topology.weld);
        store.setState({ selection: next });
        return;
      }
      if (event.key === 'Escape') {
        store.setState({ selection: clearSelection(state.selection) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store, topology]);
}