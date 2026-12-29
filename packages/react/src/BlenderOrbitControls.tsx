import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

/**
 * Минимальная адаптация OrbitControls под Blender:
 * СКМ + drag — вращение, Shift + СКМ + drag — панорамирование,
 * колесо — масштаб. Для удобства вращение также доступно ЛКМ
 * (пикинг выполняется по клику с проверкой смещения указателя).
 */
interface ControlsLike {
  mouseButtons: { MIDDLE: THREE.MOUSE };
  domElement: HTMLElement;
}

export function BlenderOrbitControls() {
  const controls = useThree((state) => state.controls) as unknown as ControlsLike | null;

  useEffect(() => {
    if (!controls) return;
    const domElement = controls.domElement;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 1) return;
      controls.mouseButtons.MIDDLE = event.shiftKey ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    };
    domElement.addEventListener('pointerdown', handlePointerDown);
    return () => domElement.removeEventListener('pointerdown', handlePointerDown);
  }, [controls]);

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.1}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      }}
    />
  );
}
