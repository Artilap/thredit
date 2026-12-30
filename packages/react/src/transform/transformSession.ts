import * as THREE from 'three';
import {
  collectAffectedVertices,
  computePivot,
  rotateMesh,
  scaleMeshBasis,
  translateMesh,
  type EdgeTable,
  type EditableMesh,
  type SelectionState,
  type VertexWeldMap,
} from '@thredit/core';
import { applyTransformPreview, revertTransformPreview } from './transformPreview';

/** Параметры сессии трансформации */
export interface TransformSessionParams {
  meshRef: React.MutableRefObject<THREE.Mesh | null>;
  mesh: EditableMesh;
  selection: SelectionState;
  weld: VertexWeldMap;
  table: EdgeTable;
}

/** Операция трансформации (любая из поддерживаемых сессией) */
export type TransformOp =
  | { type: 'translate'; delta: [number, number, number] }
  | { type: 'scale'; scale: [number, number, number] }
  | { type: 'scaleBasis'; basis: GizmoBasis; scale: [number, number, number] }
  | { type: 'rotate'; axis: [number, number, number]; angle: number };

/** Ортонормированный базис (локальные оси gizmo в мировых координатах) */
export interface GizmoBasis {
  x: [number, number, number];
  y: [number, number, number];
  z: [number, number, number];
}

/**
 * Активная сессия трансформации (перетаскивание ручки или модальный режим).
 *
 * Хранит снимок positions начала операции (baseMesh), множество затронутых
 * логических вершин и pivot (центр gizmo). Превью мутует только
 * position-атрибут геометрии; при подтверждении создаётся новый
 * иммутабельный EditableMesh, при отмене атрибут восстанавливается из снимка.
 */
export class TransformSession {
  readonly baseMesh: EditableMesh;
  readonly weld: VertexWeldMap;
  readonly affected: Set<number>;
  /** Центр gizmo на старте операции (pivot для scale/rotate) */
  readonly pivot: [number, number, number];
  private readonly initialPositions: Float32Array;
  private readonly meshRef: React.MutableRefObject<THREE.Mesh | null>;
  private op: TransformOp = { type: 'translate', delta: [0, 0, 0] };

  constructor(params: TransformSessionParams) {
    this.initialPositions = new Float32Array(params.mesh.positions);
    this.baseMesh = { ...params.mesh, positions: this.initialPositions };
    this.weld = params.weld;
    this.affected = collectAffectedVertices(params.selection, params.table, params.weld);
    this.meshRef = params.meshRef;
    const pivotResult = computePivot(params.mesh, params.selection, {
      weld: params.weld,
      table: params.table,
    });
    this.pivot = pivotResult?.center ?? [0, 0, 0];
  }

  /** Сессия не трогает ни одной вершины — операцию начинать нельзя */
  get isEmpty(): boolean {
    return this.affected.size === 0;
  }

  /** Обновить превью операцией (translate / scale / scaleBasis / rotate) */
  applyOp(op: TransformOp): void {
    this.op = op;
    applyTransformPreview(this.meshRef, this.computePositions(op));
  }

  /** Совместимость: превью перемещения мировой дельтой */
  apply(delta: [number, number, number]): void {
    this.applyOp({ type: 'translate', delta });
  }

  /** Подтвердить: коммит нового меша в editorStore */
  commit(setMesh: (mesh: EditableMesh) => void): void {
    setMesh({ ...this.baseMesh, positions: this.computePositions(this.op) });
  }

  /** Отменить: восстановить positions из снимка начала операции */
  cancel(): void {
    revertTransformPreview(this.meshRef, this.initialPositions);
  }

  /** Позиции превью для текущей операции (чистый пересчёт от baseMesh) */
  private computePositions(op: TransformOp): Float32Array {
    switch (op.type) {
      case 'translate':
        return translateMesh(this.baseMesh, {
          delta: op.delta,
          affectedVertices: this.affected,
          weld: this.weld,
        }).positions;
      case 'scale':
        return scaleMeshBasis(this.baseMesh, {
          pivot: this.pivot,
          scale: op.scale,
          affectedVertices: this.affected,
          weld: this.weld,
        }).positions;
      case 'scaleBasis':
        return scaleMeshBasis(this.baseMesh, {
          pivot: this.pivot,
          axes: op.basis,
          scale: op.scale,
          affectedVertices: this.affected,
          weld: this.weld,
        }).positions;
      case 'rotate':
        return rotateMesh(this.baseMesh, {
          pivot: this.pivot,
          axis: op.axis,
          angle: op.angle,
          affectedVertices: this.affected,
          weld: this.weld,
        }).positions;
    }
  }
}
