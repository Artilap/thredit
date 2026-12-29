import { useEffect, useMemo } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGizmoStore } from './GizmoStoreContext';
import { createAxisLabelSprite } from './textSprite';

/** Порог смещения указателя (px): больше — жест, а не клик */
const MAX_CLICK_DELTA = 4;
const AXIS_LENGTH = 0.78;
const TIP_LENGTH = 0.24;
/** Расстояние ортокамеры виджета до центра (в мировых единицах виджета) */
const VIEW_DISTANCE = 4;

interface AxisDefinition {
  direction: THREE.Vector3;
  color: string;
  label: string;
}

const AXES: AxisDefinition[] = [
  { direction: new THREE.Vector3(1, 0, 0), color: '#e5484d', label: 'X' },
  { direction: new THREE.Vector3(0, 1, 0), color: '#46a758', label: 'Y' },
  { direction: new THREE.Vector3(0, 0, 1), color: '#3e8fdd', label: 'Z' },
];

function armColor(def: AxisDefinition, positive: boolean): THREE.Color {
  const color = new THREE.Color(def.color);
  return positive ? color : color.multiplyScalar(0.65);
}

function armQuaternion(direction: THREE.Vector3, positive: boolean): THREE.Quaternion {
  const dir = direction.clone().multiplyScalar(positive ? 1 : -1);
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
}

interface AxisLabelProps {
  /** Текст подписи: 'X' или '-X' */
  text: string;
  background: string;
  onClick: (event: ThreeEvent<MouseEvent>) => void;
}

/** Кликабельная подпись оси (спрайт с буквой) */
function AxisLabel({ text, background, onClick }: AxisLabelProps) {
  const sprite = useMemo(() => createAxisLabelSprite(text, background), [text, background]);
  useEffect(() => {
    return () => {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    };
  }, [sprite]);
  return (
    <primitive
      object={sprite}
      position={[0, AXIS_LENGTH + TIP_LENGTH + 0.32, 0]}
      onClick={onClick}
    />
  );
}

interface AxisArmProps {
  def: AxisDefinition;
  positive: boolean;
}

/** Одна ось гизмо: цилиндр + стрелка-наконечник; клик — по подписи оси */
function AxisArm({ def, positive }: AxisArmProps) {
  const dispatch = useGizmoStore((state) => state.dispatch);
  const color = useMemo(() => armColor(def, positive), [def, positive]);
  const quaternion = useMemo(() => armQuaternion(def.direction, positive), [def, positive]);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > MAX_CLICK_DELTA) return;
    const direction = def.direction.clone().multiplyScalar(positive ? 1 : -1);
    dispatch({ type: 'view', direction });
  };

  return (
    <group quaternion={quaternion}>
      <mesh position={[0, AXIS_LENGTH / 2, 0]}>
        <cylinderGeometry args={[0.035, 0.035, AXIS_LENGTH, 12]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, AXIS_LENGTH + TIP_LENGTH / 2, 0]}>
        <coneGeometry args={[0.11, TIP_LENGTH, 20]} />
        <meshStandardMaterial
          color={color}
          transparent={!positive}
          opacity={positive ? 1 : 0.85}
        />
      </mesh>
      <AxisLabel
        text={positive ? def.label : `-${def.label}`}
        background={positive ? def.color : `#${color.getHexString()}`}
        onClick={handleClick}
      />
    </group>
  );
}

/** Центральный куб: клик переключает орто/перспектива */
function ProjectionCube() {
  const dispatch = useGizmoStore((state) => state.dispatch);
  const projection = useGizmoStore((state) => state.projection);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > MAX_CLICK_DELTA) return;
    dispatch({ type: 'toggleProjection' });
  };

  return (
    <mesh onClick={handleClick}>
      <boxGeometry args={[0.42, 0.42, 0.42]} />
      <meshStandardMaterial color={projection === 'orthographic' ? '#c9a53f' : '#8a8f98'} />
    </mesh>
  );
}

/** Содержимое виджета: 6 осей + центральный куб; ориентация следует за камерой */
export function GizmoAxesScene() {
  const viewQuaternion = useGizmoStore((state) => state.viewQuaternion);

  useFrame(({ camera }) => {
    camera.quaternion.copy(viewQuaternion);
    camera.position.set(0, 0, VIEW_DISTANCE).applyQuaternion(viewQuaternion);
  });

  return (
    <group>
      {AXES.map((def) => (
        <AxisArm key={def.label} def={def} positive />
      ))}
      {AXES.map((def) => (
        <AxisArm key={`negative-${def.label}`} def={def} positive={false} />
      ))}
      <ProjectionCube />
    </group>
  );
}
