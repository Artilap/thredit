import { useCallback } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { AXIS_COLORS } from './TranslateHandles';
import type { GizmoAxis, GizmoGrabHandler } from './useGizmoDrag';

/** Радиус колец в единицах gizmo */
const RING_RADIUS = 0.9;
/** Радиус внешнего кольца (вращение вокруг оси взгляда) */
const VIEW_RING_RADIUS = 1.1;

function makeRingGeometry(radius: number, tube: number): THREE.TorusGeometry {
  // Тор по умолчанию лежит в плоскости XY (нормаль — ось Z)
  return new THREE.TorusGeometry(radius, tube, 12, 64);
}

const RING_GEOMETRY = makeRingGeometry(RING_RADIUS, 0.015);
const RING_HOT_GEOMETRY = makeRingGeometry(RING_RADIUS, 0.12);
const VIEW_RING_GEOMETRY = makeRingGeometry(VIEW_RING_RADIUS, 0.012);
const VIEW_RING_HOT_GEOMETRY = makeRingGeometry(VIEW_RING_RADIUS, 0.12);

const RING_MATERIALS: Record<GizmoAxis, THREE.MeshBasicMaterial> = {
  x: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.x, depthTest: false, transparent: true }),
  y: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.y, depthTest: false, transparent: true }),
  z: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.z, depthTest: false, transparent: true }),
};

const VIEW_RING_MATERIAL = new THREE.MeshBasicMaterial({
  color: '#dddddd',
  depthTest: false,
  transparent: true,
  opacity: 0.5,
});

const HOT_ZONE_MATERIAL = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

/** Ориентация тора (нормаль Z) на мировую ось кольца */
const RING_ROTATIONS: Record<GizmoAxis, [number, number, number]> = {
  x: [0, Math.PI / 2, 0],
  y: [Math.PI / 2, 0, 0],
  z: [0, 0, 0],
};

/** Кольцо вращения вокруг оси */
function RotateAxisRing({ axis, onGrab }: { axis: GizmoAxis; onGrab: GizmoGrabHandler }) {
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'rotateAxis', axis }, event);
    },
    [axis, onGrab],
  );
  return (
    <group rotation={RING_ROTATIONS[axis]}>
      <mesh geometry={RING_GEOMETRY} material={RING_MATERIALS[axis]} renderOrder={999} />
      <mesh
        geometry={RING_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
      />
    </group>
  );
}

/** Внешнее кольцо — вращение вокруг оси взгляда */
function RotateViewRing({ onGrab }: { onGrab: GizmoGrabHandler }) {
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'rotateView' }, event);
    },
    [onGrab],
  );
  return (
    <>
      <mesh geometry={VIEW_RING_GEOMETRY} material={VIEW_RING_MATERIAL} renderOrder={999} />
      <mesh
        geometry={VIEW_RING_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
      />
    </>
  );
}

/** Кольца поворота: вокруг X, Y, Z и внешнее (ось взгляда) */
export function RotateHandles({ onGrab }: { onGrab: GizmoGrabHandler }) {
  return (
    <>
      <RotateAxisRing axis="x" onGrab={onGrab} />
      <RotateAxisRing axis="y" onGrab={onGrab} />
      <RotateAxisRing axis="z" onGrab={onGrab} />
      <RotateViewRing onGrab={onGrab} />
    </>
  );
}
