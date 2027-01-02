import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { buildLogicalPositions, buildVertexWeldMap, extractEdges } from '@thredit/core';
import { useEditorStore } from '../MeshEditorProvider';
import { usePicking, type MeshTopology } from '../hooks/usePicking';
import { useDeleteOperation } from '../hooks/useDeleteOperation';
import { useSelectionKeyboard } from '../hooks/useSelectionKeyboard';
import { useUndoKeyboard } from '../hooks/useUndoKeyboard';
import { FACE_BASE_COLOR } from './colors';
import { FaceHighlight } from './FaceHighlight';
import { HighlightedEdges } from './HighlightedEdges';
import { VertexPointsOverlay } from './VertexPointsOverlay';
import { WireframeOverlay } from './WireframeOverlay';
import { TransformGizmo } from '../transform';

/** Свойства отображения поверхностей меша */
export interface EditableMeshViewProps {
  /** Двусторонний рендер: грани видны с обеих сторон (по умолчанию включён) */
  doubleSided?: boolean;
  /** Непрозрачность поверхностей 0..1 (по умолчанию 1 — непрозрачно) */
  surfaceOpacity?: number;
}

/**
 * Рендер редактируемого меша с системой выделения этапа 2:
 * единый hover-пикинг (вершина > ребро > грань), каркас и точки
 * вершин поверх сетки, подсветка граней через color-атрибут.
 */
export function EditableMeshView({
  doubleSided = true,
  surfaceOpacity = 1,
}: EditableMeshViewProps) {
  const mesh = useEditorStore((state) => state.mesh);
  const meshRef = useRef<THREE.Mesh>(null);

  const topology = useMemo<MeshTopology | null>(() => {
    if (!mesh) return null;
    const weld = buildVertexWeldMap(mesh.positions);
    const table = extractEdges(mesh, weld);
    return {
      positions: mesh.positions,
      weld,
      table,
      logicalPositions: buildLogicalPositions(mesh.positions, weld),
    };
  }, [mesh]);

  const geometry = useMemo(() => {
    if (!mesh) return null;
    const bufferGeometry = new THREE.BufferGeometry();
    bufferGeometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    const colors = new Float32Array(mesh.positions.length);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = FACE_BASE_COLOR.r;
      colors[i + 1] = FACE_BASE_COLOR.g;
      colors[i + 2] = FACE_BASE_COLOR.b;
    }
    bufferGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    bufferGeometry.computeVertexNormals();
    return bufferGeometry;
  }, [mesh]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  const { hover } = usePicking({ meshRef, topology });
  useSelectionKeyboard(topology);
  useDeleteOperation();
  useUndoKeyboard();

  if (!mesh || !topology || !geometry) return null;
  const faceCount = mesh.positions.length / 9;
  // Режим «рентгена» (как X-Ray в Blender): при непрозрачных поверхностях
  // (прозрачность 0%) внутренности фигуры не видны — задние рёбра и вершины
  // скрываются лицевыми гранями; при прозрачности > 0% видны насквозь.
  const xray = surfaceOpacity < 1;

  return (
    <>
      <mesh ref={meshRef} geometry={geometry}>
        <meshStandardMaterial
          vertexColors
          side={doubleSided ? THREE.DoubleSide : THREE.FrontSide}
          transparent={surfaceOpacity < 1}
          opacity={surfaceOpacity}
          // Сдвиг граней по глубине: рёбра/точки лежат ровно на поверхности
          // и без этого конфликтуют с гранями при depthTest у оверлеев
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      <FaceHighlight
        geometry={geometry}
        faceCount={faceCount}
        quadMate={topology.table.quadMate}
        table={topology.table}
        hover={hover}
      />
      <WireframeOverlay
        table={topology.table}
        logicalPositions={topology.logicalPositions}
        hover={hover}
        xray={xray}
      />
      <HighlightedEdges
        table={topology.table}
        logicalPositions={topology.logicalPositions}
        hover={hover}
        xray={xray}
      />
      <VertexPointsOverlay
        logicalPositions={topology.logicalPositions}
        logicalCount={topology.weld.logicalCount}
        hover={hover}
        xray={xray}
      />
      <TransformGizmo meshRef={meshRef} />
    </>
  );
}