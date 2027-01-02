import { useEffect, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import {
  createConeMesh,
  createCubeMesh,
  createCylinderMesh,
  createSphereMesh,
  editableMeshFromGeometry,
  type EditableMesh,
  type PrimitiveType,
  type SelectionState,
} from '@thredit/core';
import { MeshEditorProvider, useEditorStore } from './MeshEditorProvider';
import { BlenderOrbitControls } from './BlenderOrbitControls';
import { CameraCommandExecutor, CameraGizmoOverlay, useGizmoStore, type GizmoCorner } from './gizmo';
import { EditableMeshView } from './selection/EditableMeshView';
import { TransformHud } from './transform/TransformHud';
import { TransformToolbar } from './transform/TransformToolbar';

export type ThemeName = 'dark' | 'light';

export interface MeshEditorProps {
  /** Пресет ('box' | 'sphere' | 'cone' | 'cylinder') или готовая THREE.BufferGeometry */
  initialGeometry?: PrimitiveType | THREE.BufferGeometry;
  onGeometryChange?: (mesh: EditableMesh) => void;
  onSelectionChange?: (selection: SelectionState) => void;
  theme?: ThemeName;
  /** Двусторонний рендер поверхностей: грани видны и освещаются с обеих сторон */
  doubleSided?: boolean;
  /** Непрозрачность поверхностей, 0..1 (по умолчанию 1 — непрозрачно) */
  surfaceOpacity?: number;
  /** Зарезервировано для этапа 6 (undo/redo через zundo) */
  enableUndoRedo?: boolean;
  /** Показывать гизмо навигации камерой в углу вьюпорта */
  gizmo?: boolean;
  /** Угол вьюпорта для гизмо */
  gizmoCorner?: GizmoCorner;
}

const THEMES: Record<ThemeName, { background: string; grid: string; gridCenter: string }> = {
  dark: { background: '#1b1b1f', grid: '#3a3a40', gridCenter: '#55555c' },
  light: { background: '#eef0f3', grid: '#c4c8cf', gridCenter: '#a8adb8' },
};

const PRIMITIVE_FACTORIES: Record<PrimitiveType, () => EditableMesh> = {
  box: () => createCubeMesh(1),
  sphere: () => createSphereMesh(0.5, 16, 12),
  cone: () => createConeMesh(0.5, 1, 16),
  cylinder: () => createCylinderMesh(0.5, 1, 16),
};

function resolveInitialGeometry(initial: NonNullable<MeshEditorProps['initialGeometry']>): EditableMesh {
  if (typeof initial === 'string') {
    const factory = PRIMITIVE_FACTORIES[initial];
    if (!factory) {
      throw new Error(`[thredit] unknown initialGeometry preset: "${initial}"`);
    }
    return factory();
  }
  return editableMeshFromGeometry(initial);
}

interface EditorViewportProps {
  theme: ThemeName;
  doubleSided: boolean;
  surfaceOpacity: number;
  onGeometryChange?: (mesh: EditableMesh) => void;
  onSelectionChange?: (selection: SelectionState) => void;
}

function EditorViewport({
  theme,
  doubleSided,
  surfaceOpacity,
  onGeometryChange,
  onSelectionChange,
}: EditorViewportProps) {
  const mesh = useEditorStore((state) => state.mesh);
  const selection = useEditorStore((state) => state.selection);
  const setMesh = useEditorStore((state) => state.setMesh);
  const projection = useGizmoStore((state) => state.projection);
  const colors = THEMES[theme];

  // onGeometryChange вызывается при каждой смене меша (в т.ч. после
  // undo/redo) — на него завязаны счётчики демо-оверлея.
  // Колбэк снаружи должен быть стабильным (useCallback).
  useEffect(() => {
    if (mesh) onGeometryChange?.(mesh);
  }, [mesh, onGeometryChange]);

  useEffect(() => {
    onSelectionChange?.(selection);
  }, [selection, onSelectionChange]);

  return (
    <Canvas onContextMenu={(e) => e.preventDefault()}>
      <color attach="background" args={[colors.background]} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 5, 2]} intensity={1.1} />
      <gridHelper args={[10, 10, colors.gridCenter, colors.grid]} position={[0, -0.5, 0]} />
      <PerspectiveCamera
        makeDefault={projection === 'perspective'}
        position={[2.2, 1.8, 2.2]}
        fov={45}
      />
      <OrthographicCamera
        makeDefault={projection === 'orthographic'}
        position={[2.2, 1.8, 2.2]}
        zoom={1}
        near={0.01}
        far={100}
      />
      <BlenderOrbitControls />
      <EditableMeshView doubleSided={doubleSided} surfaceOpacity={surfaceOpacity} />
      <CameraCommandExecutor />
    </Canvas>
  );
}

/**
 * Встраиваемый 3D-редактор сетки. Размер контейнера задаётся снаружи:
 * компонент занимает 100% ширины и высоты родителя.
 */
export function MeshEditor({
  initialGeometry = 'box',
  onGeometryChange,
  onSelectionChange,
  theme = 'dark',
  doubleSided = true,
  surfaceOpacity = 1,
  enableUndoRedo = false,
  gizmo = true,
  gizmoCorner = 'top-right',
}: MeshEditorProps) {
  const mesh = useMemo(() => resolveInitialGeometry(initialGeometry), [initialGeometry]);
  // Значение вне 0..1 не ломает рендер (NaN/отрицательные приравниваются к границам)
  const opacity = Math.min(1, Math.max(0, surfaceOpacity || 0));

  return (
    <MeshEditorProvider mesh={mesh} gizmoCorner={gizmoCorner}>
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
        <EditorViewport
          theme={theme}
          doubleSided={doubleSided}
          surfaceOpacity={opacity}
          onGeometryChange={onGeometryChange}
          onSelectionChange={onSelectionChange}
        />
        {gizmo && <CameraGizmoOverlay />}
        <TransformToolbar />
        <TransformHud />
      </div>
    </MeshEditorProvider>
  );
}
