import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildVertexWeldMap, computePivot, extractEdges } from '@thredit/core';
import { useEditorStore } from '../MeshEditorProvider';
import { useTransformStore } from './TransformStoreContext';
import { RotateHandles } from './RotateHandles';
import { ScaleHandles } from './ScaleHandles';
import { TranslateHandles } from './TranslateHandles';
import { useGizmoDrag } from './useGizmoDrag';
import { useModalTransform } from './useModalTransform';

/** Размер gizmo по умолчанию в пикселях */
export const DEFAULT_GIZMO_SIZE_PX = 120;

export interface TransformGizmoProps {
  /** THREE.Mesh редактируемой геометрии — для превью при перетаскивании */
  meshRef?: React.MutableRefObject<THREE.Mesh | null>;
  /** Размер gizmo в пикселях (фиксированный, не зависит от зума) */
  size?: number;
}

const IDENTITY_QUATERNION = new THREE.Quaternion();

/**
 * Корневой компонент gizmo трансформации: привязан к центру выделения,
 * имеет фиксированный экранный размер (пересчёт scale каждый кадр —
 * единственная работа в useFrame) и рендерится поверх сцены (depthTest: false).
 */
export function TransformGizmo({ meshRef, size = DEFAULT_GIZMO_SIZE_PX }: TransformGizmoProps) {
  const mesh = useEditorStore((state) => state.mesh);
  const selection = useEditorStore((state) => state.selection);
  const activeOperation = useTransformStore((state) => state.activeOperation);
  const isModal = useTransformStore((state) => state.isModal);
  const modalOp = useTransformStore((state) => state.modalOp);
  const gizmoDelta = useTransformStore((state) => state.gizmoDelta);
  const orientation = useTransformStore((state) => state.orientation);
  const viewport = useThree((state) => state.size);
  const groupRef = useRef<THREE.Group>(null);

  /** Актуальные параметры размера/дельты — без пересоздания колбэка useFrame */
  const metricsRef = useRef({ size, height: viewport.height, delta: gizmoDelta });
  metricsRef.current = { size, height: viewport.height, delta: gizmoDelta };

  const deps = useMemo(() => {
    if (!mesh) return null;
    const weld = buildVertexWeldMap(mesh.positions);
    const table = extractEdges(mesh, weld);
    return { weld, table };
  }, [mesh]);

  const pivot = useMemo(() => {
    if (!mesh || !deps) return null;
    return computePivot(mesh, selection, deps);
  }, [mesh, selection, deps]);

  /** Кватернион локальной ориентации (оси из computePivot) */
  const localQuaternion = useMemo(() => {
    const axes = pivot?.localAxes;
    if (!axes) return IDENTITY_QUATERNION;
    const matrix = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(...axes.x),
      new THREE.Vector3(...axes.y),
      new THREE.Vector3(...axes.z),
    );
    return new THREE.Quaternion().setFromRotationMatrix(matrix);
  }, [pivot]);

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group || !pivot) return;
    const { size: px, height, delta } = metricsRef.current;
    if (height <= 0) return;
    // Во время перемещения gizmo следует за указателем (pivot + delta)
    group.position.set(
      pivot.center[0] + (delta?.[0] ?? 0),
      pivot.center[1] + (delta?.[1] ?? 0),
      pivot.center[2] + (delta?.[2] ?? 0),
    );
    let worldUnitsPerPx: number;
    if (camera instanceof THREE.OrthographicCamera) {
      const worldHeight = (camera.top - camera.bottom) / (camera.zoom || 1);
      worldUnitsPerPx = worldHeight / height;
    } else {
      const distance = camera.position.distanceTo(group.position);
      const fovRad = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360;
      worldUnitsPerPx = (2 * distance * Math.tan(fovRad)) / height;
    }
    group.scale.setScalar(px * worldUnitsPerPx);
  });

  /** Захват стрелки — перетаскивание с превью и коммитом (useGizmoDrag) */
  const handleGrab = useGizmoDrag({
    meshRef: meshRef ?? { current: null },
    mesh,
    selection,
    weld: deps?.weld ?? null,
    table: deps?.table ?? null,
    pivot: pivot?.center ?? null,
    localAxes: orientation === 'local' ? (pivot?.localAxes ?? null) : null,
  });

  /** Модальный режим G (Blender): свободно, оси, плоскости, Esc/Enter */
  useModalTransform({
    meshRef: meshRef ?? { current: null },
    mesh,
    selection,
    weld: deps?.weld ?? null,
    table: deps?.table ?? null,
    pivot: pivot?.center ?? null,
    localAxes: orientation === 'local' ? (pivot?.localAxes ?? null) : null,
  });

  if (!mesh || !pivot) return null;

  const useLocal = orientation === 'local' && pivot.localAxes !== undefined;
  // В модальном режиме ручки соответствуют операции G/S/R, а не панели
  const displayOp = isModal ? (modalOp ?? activeOperation) : activeOperation;

  return (
    <group ref={groupRef} position={pivot.center} renderOrder={999}>
      <group quaternion={useLocal ? localQuaternion : IDENTITY_QUATERNION}>
        {displayOp === 'translate' && <TranslateHandles onGrab={handleGrab} />}
        {displayOp === 'scale' && <ScaleHandles onGrab={handleGrab} />}
        {displayOp === 'rotate' && <RotateHandles onGrab={handleGrab} />}
      </group>
    </group>
  );
}
