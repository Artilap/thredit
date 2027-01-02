/**
 * Кандидаты плоскостей проекции для ear clipping: нормаль Ньюэлла,
 * три координатные оси и направление наименьшей дисперсии (PCA).
 */
import type { Vec3 } from './helpers';

export function candidateProjectionNormals(corners: readonly Vec3[]): Vec3[] {
  const result: Vec3[] = [];
  const push = (n: Vec3): void => {
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len > 1e-9) result.push([n[0] / len, n[1] / len, n[2] / len]);
  };
  // Нормаль Ньюэлла
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  push([nx, ny, nz]);
  // Координатные оси
  push([1, 0, 0]);
  push([0, 1, 0]);
  push([0, 0, 1]);
  // PCA: направление наименьшей дисперсии — степенные итерации на
  // (trace·I − C), чей старший собственный вектор соответствует
  // минимальному собственному значению ковариации C
  const cov = covariance(corners);
  const trace = cov[0] + cov[3] + cov[5];
  let v: Vec3 = [1, 0.37, 0.73];
  for (let iter = 0; iter < 32; iter++) {
    const x = (trace - cov[0]) * v[0] - cov[1] * v[1] - cov[2] * v[2];
    const y = -cov[1] * v[0] + (trace - cov[3]) * v[1] - cov[4] * v[2];
    const z = -cov[2] * v[0] - cov[4] * v[1] + (trace - cov[5]) * v[2];
    const len = Math.hypot(x, y, z);
    if (len < 1e-12) break;
    v = [x / len, y / len, z / len];
  }
  push(v);
  return result;
}

/** Матрица ковариации вершин (относительно центроида), упаковка [xx,xy,xz,yy,yz,zz] */
function covariance(corners: readonly Vec3[]): number[] {
  const n = corners.length;
  const cx = corners.reduce((s, p) => s + p[0], 0) / n;
  const cy = corners.reduce((s, p) => s + p[1], 0) / n;
  const cz = corners.reduce((s, p) => s + p[2], 0) / n;
  const c = [0, 0, 0, 0, 0, 0];
  for (const p of corners) {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    const dz = p[2] - cz;
    c[0] += dx * dx;
    c[1] += dx * dy;
    c[2] += dx * dz;
    c[3] += dy * dy;
    c[4] += dy * dz;
    c[5] += dz * dz;
  }
  return c;
}
