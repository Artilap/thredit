import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { createGizmoStore, type GizmoState, type GizmoStore } from './gizmoStore';

const GizmoStoreContext = createContext<GizmoStore | null>(null);

/**
 * Создаёт изолированный стор гизмо навигации. Каждый <MeshEditor /> получает
 * собственный стор — его виджет-оверлей (второй Canvas) и основной Canvas
 * общаются через него.
 */
export function GizmoStoreProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createGizmoStore(), []);
  return <GizmoStoreContext.Provider value={store}>{children}</GizmoStoreContext.Provider>;
}

function useGizmoStoreContext(): GizmoStore {
  const store = useContext(GizmoStoreContext);
  if (!store) {
    throw new Error('[thredit] gizmo hooks must be used inside <MeshEditorProvider>');
  }
  return store;
}

/** Реактивный доступ к состоянию гизмо */
export function useGizmoStore<T>(selector: (state: GizmoState) => T): T {
  return useStore(useGizmoStoreContext(), selector);
}

/** Доступ к API стора (подписки, getState) — без реактивности */
export function useGizmoStoreApi(): GizmoStore {
  return useGizmoStoreContext();
}
