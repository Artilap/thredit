import { expect, it } from 'vitest';
import { createCubeMesh, createSphereMesh } from '../src/createPrimitiveMeshes';
import { createCubeMesh as cubeRoot } from '../src/createCubeMesh';
import { extractEdges } from '../src/topology/edges';
import { dissolveFaces } from '../src/topology/dissolveFaces';
import { buildDissolveRegions } from '../src/topology/dissolve';
import { computeFaceNormal } from '../src/topology/helpers';
import { buildVertexWeldMap } from '../src/topology/weldVertices';

function stats(mesh: ReturnType<typeof createSphereMesh>, label: string) {
  const table = extractEdges(mesh, buildVertexWeldMap(mesh.positions));
  let openEdges = 0;
  for (const e of table.edges.values()) if (e.faces.length !== 2) openEdges++;
  let badNormals = 0;
  const count = mesh.positions.length / 9;
  for (let f = 0; f < count; f++) {
    const n = computeFaceNormal(mesh.positions, f);
    const cx = (mesh.positions[f * 9] + mesh.positions[f * 9 + 3] + mesh.positions[f * 9 + 6]) / 3;
    const cy = (mesh.positions[f * 9 + 1] + mesh.positions[f * 9 + 4] + mesh.positions[f * 9 + 7]) / 3;
    const cz = (mesh.positions[f * 9 + 2] + mesh.positions[f * 9 + 5] + mesh.positions[f * 9 + 8]) / 3;
    if (n[0] * cx + n[1] * cy + n[2] * cz <= 0) badNormals++;
  }
  console.log(label, 'faces', count, 'openEdges', openEdges, 'badNormals', badNormals);
}

it('debug', () => {
  // Пользовательский сценарий: полоса квадов от полюса до полюса
  const sphere = createSphereMesh(0.5, 16, 12);
  const strip = new Set<number>([0]);
  for (let r = 1; r <= 10; r++) {
    const start = 16 + (r - 1) * 32;
    strip.add(start);
    strip.add(start + 1);
  }
  strip.add(336);
  const resStrip = dissolveFaces(sphere, strip);
  console.log('strip faces', sphere.positions.length / 9, '->', resStrip.positions.length / 9);
  stats(resStrip, 'strip');
  const badTris: string[] = [];
  {
    const cS = resStrip.positions.length / 9;
    for (let f = 0; f < cS; f++) {
      const n = computeFaceNormal(resStrip.positions, f);
      const cx = (resStrip.positions[f * 9] + resStrip.positions[f * 9 + 3] + resStrip.positions[f * 9 + 6]) / 3;
      const cy = (resStrip.positions[f * 9 + 1] + resStrip.positions[f * 9 + 4] + resStrip.positions[f * 9 + 7]) / 3;
      const cz = (resStrip.positions[f * 9 + 2] + resStrip.positions[f * 9 + 5] + resStrip.positions[f * 9 + 8]) / 3;
      if (n[0] * cx + n[1] * cy + n[2] * cz <= 0) {
        badTris.push(
          `f${f}: n=[${n.map((v) => v.toFixed(2))}] c=[${[cx, cy, cz].map((v) => v.toFixed(2))}] ` +
            `p=[[${resStrip.positions[f * 9].toFixed(2)},${resStrip.positions[f * 9 + 1].toFixed(2)},${resStrip.positions[f * 9 + 2].toFixed(2)}],[${resStrip.positions[f * 9 + 3].toFixed(2)},${resStrip.positions[f * 9 + 4].toFixed(2)},${resStrip.positions[f * 9 + 5].toFixed(2)}],[${resStrip.positions[f * 9 + 6].toFixed(2)},${resStrip.positions[f * 9 + 7].toFixed(2)},${resStrip.positions[f * 9 + 8].toFixed(2)}]]`,
        );
      }
    }
  }
  console.log(badTris.join('\n'));
  // Детали региона полосы
  const tblS = extractEdges(sphere, buildVertexWeldMap(sphere.positions));
  const internalS = new Set<string>();
  for (const edge of tblS.edges.values()) {
    if (
      edge.faces.length === 2 &&
      strip.has(edge.faces[0].faceIndex) &&
      strip.has(edge.faces[1].faceIndex)
    ) {
      internalS.add(edge.key);
    }
  }
  const planS = buildDissolveRegions(sphere, internalS, tblS);
  for (const region of planS.regions) {
    console.log('region faces', region.faces.length, 'loop', region.loop.length, 'copies', region.copyOf.length);
    console.log(
      'loop pts',
      region.loop
        .map((v, i) => {
          const c = region.copyOf[i];
          return `${v}:[${sphere.positions[c * 3].toFixed(2)},${sphere.positions[c * 3 + 1].toFixed(2)},${sphere.positions[c * 3 + 2].toFixed(2)}]`;
        })
        .join(' '),
    );
  }

  // Полный веер полюса (16 треугольников)
  const sphere2 = createSphereMesh(0.5, 16, 12);
  const pole = new Set<number>();
  for (let i = 0; i < 16; i++) pole.add(i);
  const resPole = dissolveFaces(sphere2, pole);
  console.log('pole faces', sphere2.positions.length / 9, '->', resPole.positions.length / 9);
  stats(resPole, 'pole');

  // 2×2 квада вокруг вершины кольца
  const sphere3 = createSphereMesh(0.5, 16, 12);
  const patch = new Set<number>([16, 17, 18, 19, 48, 49, 50, 51]);
  const resPatch = dissolveFaces(sphere3, patch);
  console.log('patch faces', sphere3.positions.length / 9, '->', resPatch.positions.length / 9);
  stats(resPatch, 'patch');

  // Куб: две смежные стороны
  const mesh = cubeRoot(1);
  const table = extractEdges(mesh, buildVertexWeldMap(mesh.positions));
  const sides: number[][] = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [8, 9],
    [10, 11],
  ];
  for (const B of sides.slice(1)) {
    const sel = new Set([0, 1, ...B]);
    const internal = new Set<string>();
    for (const [key, edge] of table.edges) {
      if (edge.faces.length === 2 && edge.faces.every((r) => sel.has(r.faceIndex))) internal.add(key);
    }
    if (internal.size < 3) continue;
    const result = dissolveFaces(mesh, sel);
    stats(result, `cube sides 0,1+${B}`);
    const rt = extractEdges(result, buildVertexWeldMap(result.positions));
    for (const e of rt.edges.values()) {
      if (e.faces.length !== 2) {
        console.log(
          '  open edge',
          e.key,
          'faces',
          e.faces.length,
          'coords',
          [e.a, e.b].map((v) => {
            const ref = e.faces[0];
            const copy = e.faces.length === 1 ? (e.faces[0].copyA) : rt.faceEdges[0][0];
            return `${rt.positions[ref ? e.faces[0].copyA * 3 : 0]}`;
          }),
        );
      }
    }
  }

  // Детали заполнения для B=[4,5]: контур региона и треугольники
  const cube = cubeRoot(1);
  const tbl = extractEdges(cube, buildVertexWeldMap(cube.positions));
  const selB = new Set([0, 1, 4, 5]);
  const intB = new Set<string>();
  for (const [key, edge] of tbl.edges) {
    if (edge.faces.length === 2 && edge.faces.every((r) => selB.has(r.faceIndex))) intB.add(key);
  }
  console.log('internal', [...intB]);
  for (const f of selB) console.log('face', f, tbl.faceVertices[f].join(','), 'quadMate', tbl.quadMate[f]);
  expect(true).toBe(true);
});
