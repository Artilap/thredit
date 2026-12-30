import { useCallback } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { GIZMO_HOVER_MATERIAL, GIZMO_HOVER_SOFT_MATERIAL, handleMaterial } from './handleMaterials';
import { useHandleHighlight, useHandleHover } from './useHandleHighlight';
import type { GrabTarget, GizmoGrabHandler, GizmoAxis, GizmoPlane } from './useGizmoDrag';

/** Цвета осей gizmo (конвенция Blender: X красная, Y зелёная, Z синяя) */
export const AXIS_COLORS: Record<GizmoAxis, string> = {
  x: '#ff4d4d',
  y: '#5ad35a',
  z: '#4d7dff',
};

/** Цвета плоскостных ручек (смесь цветов осей своей плоскости) */
export const PLANE_COLORS: Record<GizmoPlane, string> = {
  xy: '#d9d94d',
  xz: '#e04de0',
  yz: '#4de0d9',
};

/** Цвет центрального куба (свободное перемещение) */
export const CENTER_COLOR = '#dddddd';

/** Цвет подсветки ручек — GIZMO_HOVER_COLOR в handleMaterials.ts */

/** Длины ручек в единицах gizmo (1.0 = полный размер в px) */
export const SHAFT_LENGTH = 0.75;
export const TIP_LENGTH = 0.25;

function makeShaftGeometry(): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(0.02, 0.02, SHAFT_LENGTH, 12);
  geometry.translate(0, SHAFT_LENGTH / 2, 0);
  return geometry;
}

function makeTipGeometry(): THREE.ConeGeometry {
  const geometry = new THREE.ConeGeometry(0.06, TIP_LENGTH, 16);
  geometry.translate(0, SHAFT_LENGTH + TIP_LENGTH / 2, 0);
  return geometry;
}

/** Невидимая обёртка-хот-зона вокруг видимой ручки (лёгкий захват).
 * Диаметр 0.38 ед. gizmo ≈ 44–46px при гизмо 120px — требование ТЗ для касаний */
function makeHotZoneGeometry(): THREE.CylinderGeometry {
  const length = SHAFT_LENGTH + TIP_LENGTH;
  const geometry = new THREE.CylinderGeometry(0.19, 0.19, length, 8);
  geometry.translate(0, length / 2, 0);
  return geometry;
}

/** Геометрии и материалы создаются один раз на модуль (не на кадр/рендер) */
const SHAFT_GEOMETRY = makeShaftGeometry();
const TIP_GEOMETRY = makeTipGeometry();
const HOT_ZONE_GEOMETRY = makeHotZoneGeometry();
const PLANE_GEOMETRY = new THREE.PlaneGeometry(0.16, 0.16);
const PLANE_HOT_GEOMETRY = new THREE.PlaneGeometry(0.37, 0.37); // ≥44px при 120px
const CENTER_GEOMETRY = new THREE.BoxGeometry(0.1, 0.1, 0.1);
const CENTER_HOT_GEOMETRY = new THREE.BoxGeometry(0.37, 0.37, 0.37); // ≥44px при 120px

const AXIS_MATERIALS: Record<GizmoAxis, THREE.MeshBasicMaterial> = {
  x: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.x, depthTest: false, transparent: true }),
  y: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.y, depthTest: false, transparent: true }),
  z: new THREE.MeshBasicMaterial({ color: AXIS_COLORS.z, depthTest: false, transparent: true }),
};

const PLANE_MATERIALS: Record<GizmoPlane, THREE.MeshBasicMaterial> = {
  xy: new THREE.MeshBasicMaterial({
    color: PLANE_COLORS.xy,
    depthTest: false,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
  }),
  xz: new THREE.MeshBasicMaterial({
    color: PLANE_COLORS.xz,
    depthTest: false,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
  }),
  yz: new THREE.MeshBasicMaterial({
    color: PLANE_COLORS.yz,
    depthTest: false,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
  }),
};

const CENTER_MATERIAL = new THREE.MeshBasicMaterial({
  color: CENTER_COLOR,
  depthTest: false,
  transparent: true,
});

const HOT_ZONE_MATERIAL = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

/** Ориентация оси Y (базовой оси цилиндра) на мировую ось ручки */
export const AXIS_ROTATIONS: Record<GizmoAxis, [number, number, number]> = {
  x: [0, 0, -Math.PI / 2],
  y: [0, 0, 0],
  z: [Math.PI / 2, 0, 0],
};

/** Расположение и ориентация плоскостных ручек (смещены по своей нормали) */
const PLANE_HANDLE_CONFIG: Record<
  GizmoPlane,
  { position: [number, number, number]; rotation: [number, number, number] }
> = {
  xy: { position: [0, 0, 0.4], rotation: [0, 0, 0] },
  xz: { position: [0, 0.4, 0], rotation: [-Math.PI / 2, 0, 0] },
  yz: { position: [0.4, 0, 0], rotation: [0, Math.PI / 2, 0] },
};

export interface AxisHandleProps {
  axis: GizmoAxis;
  /** Захват ручки (pointer down); событие уже остановлено от всплытия */
  onGrab: GizmoGrabHandler;
}

/**
 * Стрелка перемещения по оси: видимый вал+наконечник и невидимая хот-зона.
 * Геометрия выровнена вдоль +Y и повёрнута на мировую ось.
 */
export function AxisArrow({ axis, onGrab }: AxisHandleProps) {
  const handleId = `translate:${axis}`;
  const highlighted = useHandleHighlight(handleId);
  const hover = useHandleHover(handleId);
  const material = handleMaterial(AXIS_MATERIALS[axis], GIZMO_HOVER_MATERIAL, highlighted);
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'axis', axis }, event);
    },
    [axis, onGrab],
  );

  return (
    <group rotation={AXIS_ROTATIONS[axis]}>
      <mesh geometry={SHAFT_GEOMETRY} material={material} renderOrder={999} />
      <mesh geometry={TIP_GEOMETRY} material={material} renderOrder={999} />
      {/* Хот-зона: прозрачная геометрия, ловит pointer-события и подсветку */}
      <mesh
        geometry={HOT_ZONE_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
        onPointerOver={hover.onPointerOver}
        onPointerOut={hover.onPointerOut}
      />
    </group>
  );
}

/** Квадрат перемещения в плоскости (между парой стрелок) */
export function PlaneHandle({ plane, onGrab }: { plane: GizmoPlane; onGrab: GizmoGrabHandler }) {
  const handleId = `translate:${plane}`;
  const highlighted = useHandleHighlight(handleId);
  const hover = useHandleHover(handleId);
  const material = handleMaterial(PLANE_MATERIALS[plane], GIZMO_HOVER_SOFT_MATERIAL, highlighted);
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'plane', plane }, event);
    },
    [plane, onGrab],
  );
  const { position, rotation } = PLANE_HANDLE_CONFIG[plane];
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={PLANE_GEOMETRY} material={material} renderOrder={999} />
      <mesh
        geometry={PLANE_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
        onPointerOver={hover.onPointerOver}
        onPointerOut={hover.onPointerOut}
      />
    </group>
  );
}

/** Центральный куб — свободное перемещение в плоскости экрана */
export function CenterHandle({ onGrab }: { onGrab: GizmoGrabHandler }) {
  const highlighted = useHandleHighlight('translate:center');
  const hover = useHandleHover('translate:center');
  const material = handleMaterial(CENTER_MATERIAL, GIZMO_HOVER_MATERIAL, highlighted);
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      onGrab({ kind: 'screen' }, event);
    },
    [onGrab],
  );
  return (
    <>
      <mesh geometry={CENTER_GEOMETRY} material={material} renderOrder={999} />
      <mesh
        geometry={CENTER_HOT_GEOMETRY}
        material={HOT_ZONE_MATERIAL}
        renderOrder={998}
        onPointerDown={handlePointerDown}
        onPointerOver={hover.onPointerOver}
        onPointerOut={hover.onPointerOut}
      />
    </>
  );
}

/** Ручки перемещения: оси, плоскости и центральный куб */
export function TranslateHandles({ onGrab }: { onGrab: GizmoGrabHandler }) {
  return (
    <>
      <AxisArrow axis="x" onGrab={onGrab} />
      <AxisArrow axis="y" onGrab={onGrab} />
      <AxisArrow axis="z" onGrab={onGrab} />
      <PlaneHandle plane="xy" onGrab={onGrab} />
      <PlaneHandle plane="xz" onGrab={onGrab} />
      <PlaneHandle plane="yz" onGrab={onGrab} />
      <CenterHandle onGrab={onGrab} />
    </>
  );
}

/** Идентификатор ручки для захвата (для отчетов/подсветки) */
export type HandleId = GrabTarget;
