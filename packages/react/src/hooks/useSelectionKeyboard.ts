import { useEffect } from 'react';
import type { EdgeTable, VertexWeldMap } from '@thredit/core';
import { clearSelection, selectAll } from '@thredit/core';
import { useEditorStoreApi } from '../MeshEditorProvider';
import type { MeshTopology } from './usePicking';

/**
 * Клавиатура выделения (этап 2; Tab/1/2/3/G/S/R — этап 3):
 *  B      — включить/выключить рамку выделения;
 *  A      — выделить всё;
 *  Alt+A  — снять всё;
 *  Esc    — выйти из рамки либо снять выделение.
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
      const key = event.key.toLowerCase();

      if (key === 'b' || key === 'и') {
        event.preventDefault();
        store.setState({ boxSelectActive: !state.boxSelectActive });
        return;
      }
      if (key === 'a' || key === 'ф') {
        event.preventDefault();
        const next = event.altKey
          ? clearSelection(state.selection)
          : selectAll(state.selection, topology.table, topology.weld);
        store.setState({ selection: next });
        return;
      }
      if (event.key === 'Escape') {
        if (state.boxSelectActive) {
          store.setState({ boxSelectActive: false });
          return;
        }
        store.setState({ selection: clearSelection(state.selection) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store, topology]);
}