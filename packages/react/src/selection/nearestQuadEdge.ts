import type { EdgeTable } from '@thredit/core';
import { quadBoundaryEdges } from '@thredit/core';
import {
  distanceToSegmentPx,
  isBehindCamera,
  type Projector,
  type ScreenCoords,
} from './screenProject';

/**
 * Граничное ребро квада, ближайшее к курсору (в экранных пикселях) —
 * задание направления кольца граней при Alt+клик по грани, как в Blender:
 * клик ближе к горизонтальному ребру квада — вертикальная полоса (сектор
 * сферы), ближе к вертикальному — горизонтальное кольцо.
 * Возвращает ключ ребра или undefined, если ни одно ребро не удалось
 * спроецировать (за камерой) — вызыватель откатится к умолчанию.
 */
export function nearestQuadEdgeToCursor(
  table: EdgeTable,
  faceIndex: number,
  projector: Projector,
  logicalPositions: Float32Array,
  px: number,
  py: number,
): string | undefined {
  const coords: ScreenCoords = { x: 0, y: 0, z: 0 };
  let bestKey: string | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const key of quadBoundaryEdges(table, faceIndex)) {
    const edge = table.edges.get(key);
    if (!edge) continue;
    const a = edge.a * 3;
    projector(logicalPositions[a], logicalPositions[a + 1], logicalPositions[a + 2], coords);
    if (isBehindCamera(coords)) continue;
    const ax = coords.x;
    const ay = coords.y;
    const b = edge.b * 3;
    projector(logicalPositions[b], logicalPositions[b + 1], logicalPositions[b + 2], coords);
    if (isBehindCamera(coords)) continue;
    const dist = distanceToSegmentPx(px, py, ax, ay, coords.x, coords.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestKey = key;
    }
  }
  return bestKey;
}
