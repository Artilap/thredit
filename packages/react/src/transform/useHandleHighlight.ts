import { useMemo } from 'react';
import { useTransformStore, useTransformStoreApi } from './TransformStoreContext';

/** true — ручка подсвечена (под курсором или перетаскивается) */
export function useHandleHighlight(handleId: string): boolean {
  const hovered = useTransformStore((state) => state.hoveredHandle);
  const dragged = useTransformStore((state) => state.draggedHandle);
  return hovered === handleId || dragged === handleId;
}

/**
 * Колбэки наведения ручки gizmo: пишут id ручки в transformStore
 * (на входе/выходе указателя — по невидимой хот-зоне ручки).
 */
export function useHandleHover(handleId: string): {
  onPointerOver: () => void;
  onPointerOut: () => void;
} {
  const store = useTransformStoreApi();
  return useMemo(
    () => ({
      onPointerOver: () => {
        store.getState().setHoveredHandle(handleId);
      },
      onPointerOut: () => {
        store.getState().setHoveredHandle(null);
      },
    }),
    [store, handleId],
  );
}
