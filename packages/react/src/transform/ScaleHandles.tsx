import { useCallback } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { AXIS_COLORS, AXIS_ROTATIONS } from './TranslateHandles';
import type { GizmoAxis, GizmoGrabHandler } from './useGizmoDrag';

/** Длина вала ручки масштаба (в единицах gizmo, 1.0 = полный размер в px) */
const SCALE_SHAFT_LENGTH = 0.75;

function makeScaleShaftGeometry(): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(0.015, 0.015, SCALE_SHAFT_LENGTH, 10);
  geometry.translate(0, SCALE_SHAFT_LENGTH / 2, 0);
  return geometry;
}

function makeScaleKnobGeometry(): THREE.BoxGeometry {
  return new THREE.BoxGeometry(0.12, 0.12, 0.12);
}

function makeScaleHotGeometry(): THREE.CylinderGeometry {
  const length = SCALE_SHAFT_LENGTH + 0.1;
  const geometry = new THREE.CylinderGeometry(0.12, 0.12, length, 8);
  geometry.translate(0, length / 2, 0);
  return geometry;
}

const SCALE_SHAFT_GEOMETRY = makeScaleShaftGeometry();
const SCALE_KNOB_GEOMETRY = makeScaleKnobGeometry();
const SCALE_HOT_GEOMETRY = makeScaleHotGeometry();
const SCALE_CENTER_GEOMETRY = new THREE.BoxGeometry(0.14, 0.14, 0.14);
const SCALE_CENTER_HOT_GEOMETRY = new THREE.BoxGeometry(0.22, 0.22, 0.22);

const SCALE_SHAFT_MATERIALS: Record<GizmoAxis, THREE.MeshBasicMaterial> = {
  x: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.x, depthTest: false, transparent: true }),
  y: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.y, depthTest: false, transparent: true }),
  z: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.z, depthTest: false, transparent: true }),
};

const SCALE_CENTER_MATERIAL = new THREE.MeshBasicMaterial({
  color: '#dddddd',
  depthTest: false,
  transparent: true,
});

const HOT_ZONE_MATERIAL = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

/** Ручка масштаба вдоль оси: вал + куб на конце + невидимая хот-зона */
function ScaleAxisHandle({ axis, onGrab }: { axis: GizmoAxis; onGrab: GizmoGrabHandler }) {
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'scaleAxis', axis }, event);
    },
    [axis, onGrab],
  );
  return (
    <group rotation={AXIS_ROTATIONS[axis]}>
      <mesh geometry={SCALE_SHAFT_GEOMETRY} material={SCALE_SHAFT_MATERIALS[axis]} renderOrder={999} />
      <mesh
        geometry={SCALE_KNOB_GEOMETRY}
        material={SCALE_SHAFT_MATERIALS[axis]}
        position={[0, SCALE_SHAFT_LENGTH, 0]}
        renderOrder={999}
      />
      <mesh
        geometry={SCALE_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
      />
    </group>
  );
}

/** Центральный куб — равномерный масштаб относительно pivot */
function ScaleCenterHandle({ onGrab }: { onGrab: GizmoGrabHandler }) {
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'scaleUniform' }, event);
    },
    [onGrab],
  );
  return (
    <>
      <mesh geometry={SCALE_CENTER_GEOMETRY} material={SCALE_CENTER_MATERIAL} renderOrder={999} />
      <mesh
        geometry={SCALE_CENTER_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
      />
    </>
  );
}

/** Ручки масштаба: оси (кубы на концах) и центральный куб (равномерный) */
export function ScaleHandles({ onGrab }: { onGrab: GizmoGrabHandler }) {
  return (
    <>
      <ScaleAxisHandle axis="x" onGrab={onGrab} />
      <ScaleAxisHandle axis="y" onGrab={onGrab} />
      <ScaleAxisHandle axis="z" onGrab={onGrab} />
      <ScaleCenterHandle onGrab={onGrab} />
    </>
  );
}
