import { createStore, type StoreApi } from 'zustand/vanilla';
import * as THREE from 'three';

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
  pendingCommand: GizmoCommand | null;
  /** Кватернион основной камеры; обновляется каждый кадр вне реактивности */
  viewQuaternion: THREE.Quaternion;
  setProjection: (projection: ProjectionMode) => void;
  dispatch: (command: GizmoCommand) => void;
  clearCommand: () => void;
}

export type GizmoStore = StoreApi<GizmoState>;

export function createGizmoStore(): GizmoStore {
  return createStore<GizmoState>((set) => ({
    projection: 'perspective',
    pendingCommand: null,
    viewQuaternion: new THREE.Quaternion(),
    setProjection: (projection) => set({ projection }),
    dispatch: (pendingCommand) => set({ pendingCommand }),
    clearCommand: () => set({ pendingCommand: null }),
  }));
}
