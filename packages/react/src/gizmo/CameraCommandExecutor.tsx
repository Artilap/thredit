import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGizmoStore, useGizmoStoreApi } from './GizmoStoreContext';
import type { GizmoCommand } from './gizmoStore';

const TWEEN_DURATION_MS = 300;
/** Сколько кадров удерживать перенесённый вид (переподключение OrbitControls) */
const RESTORE_FRAMES = 5;
/** FOV перспективной камеры основного вьюпорта (синхронизирован с EditorViewport) */
const PERSPECTIVE_FOV = 45;

interface OrbitControlsLike {
  target: THREE.Vector3;
  enabled: boolean;
  update: () => void;
}

interface TweenState {
  startedAt: number;
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  target: THREE.Vector3;
}

interface RestoreState {
  frames: number;
  position: THREE.Vector3;
  target: THREE.Vector3;
  /** > 0 — применить к ортокамере после переключения проекции */
  zoom: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Мост между гизмо-оверлеем (второй Canvas) и основным вьюпортом:
 * выполняет команды вида (твин 300 мс) и переключение орто/перспектива,
 * каждый кадр публикует кватернион основной камеры для виджета.
 */
export function CameraCommandExecutor() {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as unknown as OrbitControlsLike | null;
  const size = useThree((state) => state.size);
  const projection = useGizmoStore((state) => state.projection);
  const setProjection = useGizmoStore((state) => state.setProjection);
  const gizmoStore = useGizmoStoreApi();

  const tweenRef = useRef<TweenState | null>(null);
  const restoreRef = useRef<RestoreState | null>(null);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  useEffect(() => {
    return gizmoStore.subscribe((state) => {
      const command: GizmoCommand | null = state.pendingCommand;
      if (!command || !controls) return;
      state.clearCommand();

      if (command.type === 'view') {
        const target = controls.target;
        const radius = camera.position.distanceTo(target);
        tweenRef.current = {
          startedAt: performance.now(),
          fromPosition: camera.position.clone(),
          toPosition: command.direction.clone().normalize().multiplyScalar(radius).add(target),
          target: target.clone(),
        };
        controls.enabled = false;
        return;
      }

      // toggleProjection: запоминаем вид, затем меняем проекцию
      const distance = camera.position.distanceTo(controls.target);
      const fovRad = THREE.MathUtils.degToRad(PERSPECTIVE_FOV);
      const isOrtho = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;

      if (projection === 'perspective' && !isOrtho) {
        // Видимый размер ортокамеры по высоте = size.height / zoom;
        // приравниваем к видимой высоте перспективы на текущей дистанции.
        const zoom = sizeRef.current.height / (2 * distance * Math.tan(fovRad / 2));
        restoreRef.current = {
          frames: 0,
          position: camera.position.clone(),
          target: controls.target.clone(),
          zoom,
        };
        setProjection('orthographic');
        return;
      }

      if (projection === 'orthographic' && isOrtho) {
        const ortho = camera as THREE.OrthographicCamera;
        const visibleHeight = sizeRef.current.height / ortho.zoom;
        const newDistance = visibleHeight / (2 * Math.tan(fovRad / 2));
        const direction = camera.position.clone().sub(controls.target).normalize();
        restoreRef.current = {
          frames: 0,
          position: controls.target.clone().add(direction.multiplyScalar(newDistance)),
          target: controls.target.clone(),
          zoom: 0,
        };
        setProjection('perspective');
      }
    });
  }, [gizmoStore, controls, camera, projection, setProjection]);

  useFrame(() => {
    gizmoStore.getState().viewQuaternion.copy(camera.quaternion);

    const tween = tweenRef.current;
    if (tween) {
      const progress = Math.min((performance.now() - tween.startedAt) / TWEEN_DURATION_MS, 1);
      const eased = easeInOutCubic(progress);
      camera.position.lerpVectors(tween.fromPosition, tween.toPosition, eased);
      if (controls) {
        controls.target.copy(tween.target);
        controls.update();
      }
      if (progress >= 1) {
        tweenRef.current = null;
        if (controls) controls.enabled = true;
      }
    }

    // Перенос вида после смены makeDefault-камеры (и возможного пересоздания controls)
    const restore = restoreRef.current;
    if (restore) {
      camera.position.copy(restore.position);
      if (controls) {
        controls.target.copy(restore.target);
        controls.update();
      }
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera && restore.zoom > 0) {
        camera.zoom = restore.zoom;
        camera.updateProjectionMatrix();
      }
      restore.frames += 1;
      if (restore.frames >= RESTORE_FRAMES) restoreRef.current = null;
    }
  });

  return null;
}
