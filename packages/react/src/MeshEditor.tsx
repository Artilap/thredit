import { useEffect, useMemo } from 'react';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import {
  createCubeMesh,
  editableMeshFromGeometry,
  type EditableMesh,
  type SelectionState,
} from '@thredit/core';
import { MeshEditorProvider, useEditorStore } from './MeshEditorProvider';
import { BlenderOrbitControls } from './BlenderOrbitControls';
import { CameraCommandExecutor, CameraGizmoOverlay, useGizmoStore, type GizmoCorner } from './gizmo';

export type ThemeName = 'dark' | 'light';

export interface MeshEditorProps {
  /** Пресет 'box' или готовая THREE.BufferGeometry */
  initialGeometry?: 'box' | THREE.BufferGeometry;
  onGeometryChange?: (mesh: EditableMesh) => void;
  onSelectionChange?: (selection: SelectionState) => void;
  theme?: ThemeName;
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

/** Порог смещения указателя (px): меньше — клик-пикинг, больше — вращение вида */
const PICK_MAX_DELTA = 4;

function resolveInitialGeometry(initial: NonNullable<MeshEditorProps['initialGeometry']>): EditableMesh {
  if (typeof initial === 'string') {
    if (initial !== 'box') {
      throw new Error(`[thredit] unknown initialGeometry preset: "${initial}"`);
    }
    return createCubeMesh(1);
  }
  return editableMeshFromGeometry(initial);
}

function EditableMeshView() {
  const mesh = useEditorStore((state) => state.mesh);
  const setSelection = useEditorStore((state) => state.setSelection);

  const geometry = useMemo(() => {
    if (!mesh) return null;
    const bufferGeometry = new THREE.BufferGeometry();
    bufferGeometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    bufferGeometry.computeVertexNormals();
    return bufferGeometry;
  }, [mesh]);

  if (!mesh || !geometry) return null;

  const handlePick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > PICK_MAX_DELTA || event.faceIndex == null) return;
    setSelection({
      mode: 'face',
      selectedFaces: new Set([event.faceIndex]),
      selectedEdges: new Set(),
      selectedVertices: new Set(),
    });
  };

  return (
    <mesh geometry={geometry} onClick={handlePick}>
      <meshStandardMaterial color="#c8ccd4" />
    </mesh>
  );
}

interface EditorViewportProps {
  theme: ThemeName;
  onGeometryChange?: (mesh: EditableMesh) => void;
  onSelectionChange?: (selection: SelectionState) => void;
}

function EditorViewport({ theme, onGeometryChange, onSelectionChange }: EditorViewportProps) {
  const mesh = useEditorStore((state) => state.mesh);
  const selection = useEditorStore((state) => state.selection);
  const setMesh = useEditorStore((state) => state.setMesh);
  const projection = useGizmoStore((state) => state.projection);
  const colors = THEMES[theme];

  // Начальная инициализация выполняется один раз при монтировании
  useEffect(() => {
    if (mesh) onGeometryChange?.(mesh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      <EditableMeshView />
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
  enableUndoRedo = false,
  gizmo = true,
  gizmoCorner = 'top-right',
}: MeshEditorProps) {
  const mesh = useMemo(() => resolveInitialGeometry(initialGeometry), [initialGeometry]);

  return (
    <MeshEditorProvider mesh={mesh} gizmoCorner={gizmoCorner}>
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
        <EditorViewport
          theme={theme}
          onGeometryChange={onGeometryChange}
          onSelectionChange={onSelectionChange}
        />
        {gizmo && <CameraGizmoOverlay />}
      </div>
    </MeshEditorProvider>
  );
}
