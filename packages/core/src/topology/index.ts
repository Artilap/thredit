export * from './weldVertices';
export * from './edges';
export * from './fanCap';
export * from './edgeLoop';
export * from './selectionOps';
export * from './delete';
export * from './dissolve';
export * from './dissolveCascade';
export * from './dissolveEdges';
export * from './dissolveFaces';
export * from './earClip';
// Vec3 не ре-экспортируется из barrel (конфликт с transform/pivot.Vec3);
// внутри topology используется через прямой импорт из './helpers'
export {
  DEFAULT_TOPOLOGY_EPSILON,
  computeFaceNormal,
  isDegenerateTriangle,
  normalizeVec3,
  signedDistance,
  triangleArea,
} from './helpers';
