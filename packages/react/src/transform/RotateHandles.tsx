import { useCallback } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { AXIS_COLORS } from './TranslateHandles';
import { GIZMO_HOVER_MATERIAL, handleMaterial } from './handleMaterials';
import { useHandleHighlight, useHandleHover } from './useHandleHighlight';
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
// Толщина хот-зоны 0.38 ед. gizmo ≈ 44–46px при гизмо 120px — для касаний
const RING_HOT_GEOMETRY = makeRingGeometry(RING_RADIUS, 0.19);
const VIEW_RING_GEOMETRY = makeRingGeometry(VIEW_RING_RADIUS, 0.012);
const VIEW_RING_HOT_GEOMETRY = makeRingGeometry(VIEW_RING_RADIUS, 0.19);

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
  const handleId = `rotate:${axis}`;
  const highlighted = useHandleHighlight(handleId);
  const hover = useHandleHover(handleId);
  const material = handleMaterial(RING_MATERIALS[axis], GIZMO_HOVER_MATERIAL, highlighted);
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'rotateAxis', axis }, event);
    },
    [axis, onGrab],
  );
  return (
    <group rotation={RING_ROTATIONS[axis]}>
      <mesh geometry={RING_GEOMETRY} material={material} renderOrder={999} />
      <mesh
        geometry={RING_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
        onPointerOver={hover.onPointerOver}
        onPointerOut={hover.onPointerOut}
      />
    </group>
  );
}

/** Внешнее кольцо — вращение вокруг оси взгляда */
function RotateViewRing({ onGrab }: { onGrab: GizmoGrabHandler }) {
  const highlighted = useHandleHighlight('rotate:view');
  const hover = useHandleHover('rotate:view');
  const material = handleMaterial(VIEW_RING_MATERIAL, GIZMO_HOVER_MATERIAL, highlighted);
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'rotateView' }, event);
    },
    [onGrab],
  );
  return (
    <>
      <mesh geometry={VIEW_RING_GEOMETRY} material={material} renderOrder={999} />
      <mesh
        geometry={VIEW_RING_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
        onPointerOver={hover.onPointerOver}
        onPointerOut={hover.onPointerOut}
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
