import type { CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import { GizmoAxesScene } from './GizmoAxesScene';
import { useGizmoStore } from './GizmoStoreContext';
import { nextCornerClockwise, type GizmoCorner } from './gizmoStore';

const CORNER_OFFSET = 12;
const CORNER_STYLES: Record<GizmoCorner, CSSProperties> = {
  'top-left': { top: CORNER_OFFSET, left: CORNER_OFFSET },
  'top-right': { top: CORNER_OFFSET, right: CORNER_OFFSET },
  'bottom-left': { bottom: CORNER_OFFSET, left: CORNER_OFFSET },
  'bottom-right': { bottom: CORNER_OFFSET, right: CORNER_OFFSET },
};

/** Сколько мировых единиц видно по высоте виджета (подбирает zoom ортокамеры) */
const FIT_FACTOR = 3.5;

interface CameraGizmoOverlayProps {
  /** Размер виджета в пикселях */
  size?: number;
}

/**
 * Гизмо навигации камерой: отдельный прозрачный <Canvas> фиксированного
 * размера в углу вьюпорта. События обрабатывает только область виджета,
 * остальная сцена остаётся доступной. Двойной клик перемещает виджет
 * в следующий угол экрана по часовой стрелке.
 */
export function CameraGizmoOverlay({ size = 110 }: CameraGizmoOverlayProps) {
  const corner = useGizmoStore((state) => state.corner);
  const setCorner = useGizmoStore((state) => state.setCorner);

  const handleDoubleClick = () => {
    setCorner(nextCornerClockwise(corner));
  };

  return (
    <div
      style={{
        position: 'absolute',
        ...CORNER_STYLES[corner],
        width: size,
        height: size,
        zIndex: 10,
      }}
      onDoubleClick={handleDoubleClick}
    >
      <Canvas
        orthographic
        camera={{ position: [0, 0, 4], zoom: size / FIT_FACTOR, near: 0.1, far: 20 }}
        gl={{ alpha: true, antialias: true }}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <ambientLight intensity={1.1} />
        <directionalLight position={[2, 3, 4]} intensity={1.4} />
        <GizmoAxesScene />
      </Canvas>
    </div>
  );
}
