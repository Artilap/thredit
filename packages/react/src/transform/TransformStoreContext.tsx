import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { createTransformStore, type TransformState, type TransformStore } from './transformStore';

const TransformStoreContext = createContext<TransformStore | null>(null);

/**
 * Изолированный стор gizmo трансформации: каждый <MeshEditor /> получает
 * собственное состояние (режим, ограничения, превью).
 */
export function TransformStoreProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createTransformStore(), []);
  return (
    <TransformStoreContext.Provider value={store}>{children}</TransformStoreContext.Provider>
  );
}

function useTransformStoreContext(): TransformStore {
  const store = useContext(TransformStoreContext);
  if (!store) {
    throw new Error('[thredit] transform hooks must be used inside <MeshEditorProvider>');
  }
  return store;
}

/** Реактивный доступ к состоянию gizmo трансформации */
export function useTransformStore<T>(selector: (state: TransformState) => T): T {
  return useStore(useTransformStoreContext(), selector);
}

/** Доступ к API стора без подписки на рендер — для обработчиков событий */
export function useTransformStoreApi(): TransformStore {
  return useTransformStoreContext();
}
