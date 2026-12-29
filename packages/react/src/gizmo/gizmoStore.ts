import { createStore, type StoreApi } from 'zustand/vanilla';
import * as THREE from 'three';

/** Углы вьюпорта для позиционирования гизмо */
export type GizmoCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** Порядок углов по часовой стрелке (для двойного клика по виджету) */
export const CORNERS_CLOCKWISE: GizmoCorner[] = [
  'top-right',
  'bottom-right',
  'bottom-left',
  'top-left',
];

/** Проекция основного вьюпорта; переключается кликом по центральному кубу гизмо */
export type ProjectionMode = 'perspective' | 'orthographic';

export interface GizmoViewCommand {
  type: 'view';
  /** Единичный вектор мирового направления, вдоль которого встаёт камера */
  direction: THREE.Vector3;
}

export interface GizmoToggleProjectionCommand {
  type: 'toggleProjection';
}

export type GizmoCommand = GizmoViewCommand | GizmoToggleProjectionCommand;

export interface GizmoState {
  projection: ProjectionMode;
  /** Текущий угол вьюпорта, где расположен виджет */
  corner: GizmoCorner;
  pendingCommand: GizmoCommand | null;
  /** Кватернион основной камеры; обновляется каждый кадр вне реактивности */
  viewQuaternion: THREE.Quaternion;
  setProjection: (projection: ProjectionMode) => void;
  setCorner: (corner: GizmoCorner) => void;
  dispatch: (command: GizmoCommand) => void;
  clearCommand: () => void;
}

export type GizmoStore = StoreApi<GizmoState>;

export function createGizmoStore(initialCorner: GizmoCorner = 'top-right'): GizmoStore {
  return createStore<GizmoState>((set) => ({
    projection: 'perspective',
    corner: initialCorner,
    pendingCommand: null,
    viewQuaternion: new THREE.Quaternion(),
    setProjection: (projection) => set({ projection }),
    setCorner: (corner) => set({ corner }),
    dispatch: (pendingCommand) => set({ pendingCommand }),
    clearCommand: () => set({ pendingCommand: null }),
  }));
}

/** Следующий угол по часовой стрелке от текущего */
export function nextCornerClockwise(corner: GizmoCorner): GizmoCorner {
  const index = CORNERS_CLOCKWISE.indexOf(corner);
  return CORNERS_CLOCKWISE[(index + 1) % CORNERS_CLOCKWISE.length];
}
