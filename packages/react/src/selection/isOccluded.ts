import * as THREE from 'three';

/**
 * Проверка окклюзии точки поверхности в стиле Blender: элемент доступен
 * для наведения/клика, только если он лежит на видимой (ближней к камере)
 * стороне меша. Луч пускается из камеры через NDC-проекцию точки
 * (`setFromCamera`), поэтому точка лежит на луче при любой проекции
 * (перспектива и орто). Если первое пересечение с мешем заметно ближе
 * самой точки — точка скрыта лицевой поверхностью.
 *
 * Смежные с элементом грани, которые луч пересекает в той же точке
 * поверхности, перекрытием не считаются: расстояние сравнивается с
 * относительным допуском `eps`.
 *
 * @param raycaster переиспользуемый raycaster вызывающего кода
 * @returns true, если точка скрыта передней поверхностью меша
 */
export function isPointOccluded(
  mesh: THREE.Object3D,
  camera: THREE.Camera,
  point: THREE.Vector3,
  raycaster: THREE.Raycaster,
): boolean {
  const ndc = point.clone().project(camera);
  // Точка за дальней плоскостью/вне диапазона глубины — пикинг её
  // всё равно отфильтрует, окклюзией не считается.
  if (ndc.z < -1 || ndc.z > 1) return false;
  raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  const tPoint = point.distanceTo(raycaster.ray.origin);
  const hits = raycaster.intersectObject(mesh, false);
  if (hits.length === 0) return false;
  const eps = Math.max(1e-4, tPoint * 1e-3);
  return hits[0].distance < tPoint - eps;
}
