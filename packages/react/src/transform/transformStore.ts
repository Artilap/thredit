import { createStore, type StoreApi } from 'zustand/vanilla';

/** Активная операция gizmo */
export type TransformOperation = 'translate' | 'scale' | 'rotate';
export type AxisConstraint = 'x' | 'y' | 'z';
export type PlaneConstraint = 'xy' | 'yz' | 'xz';
export type TransformOrientation = 'global' | 'local';

/**
 * Состояние gizmo трансформации (этап 3).
 *
 * Превью геометрии хранится как Float32Array (3 float на копию вершины):
 * во время операции оно записывается в position-атрибут меша с
 * needsUpdate, при отмене восстанавливается из initialPositions,
 * при подтверждении коммитится в editorStore как новый EditableMesh.
 */
export interface TransformState {
  /** Операция постоянно отображаемого gizmo (переключается UI-панелью) */
  activeOperation: TransformOperation;
  /** true — модальный режим (G/S/R); false — перетаскивание ручки */
  isModal: boolean;
  /** Ограничение по оси (X/Y/Z в модальном режиме) */
  axisConstraint: AxisConstraint | null;
  /** Ограничение по плоскости (Shift+X/Y/Z в модальном режиме) */
  planeConstraint: PlaneConstraint | null;
  /** Накопленная строка точного числового ввода */
  numericInput: string;
  /** Ориентация осей gizmo */
  orientation: TransformOrientation;
  /** Позиции превью (3 float на копию вершины) или null вне операции */
  previewPositions: Float32Array | null;
  /** Снимок positions на старте операции (откат и база коммита) */
  initialPositions: Float32Array | null;
  /** Захваченная при перетаскивании ручка (id) */
  draggedHandle: string | null;
  /** Ручка под курсором (подсветка) */
  hoveredHandle: string | null;

  setActiveOperation: (operation: TransformOperation) => void;
  setOrientation: (orientation: TransformOrientation) => void;
  /** Старт операции: снимок positions + флаги режима */
  startOperation: (
    initialPositions: Float32Array,
    options?: { isModal?: boolean; draggedHandle?: string | null },
  ) => void;
  setPreview: (positions: Float32Array) => void;
  setAxisConstraint: (axis: AxisConstraint | null) => void;
  setPlaneConstraint: (plane: PlaneConstraint | null) => void;
  setNumericInput: (value: string) => void;
  appendNumeric: (char: string) => void;
  backspaceNumeric: () => void;
  setHoveredHandle: (handle: string | null) => void;
  /** Завершение операции (подтверждение или отмена) — сброс рабочего состояния */
  endOperation: () => void;
}

export type TransformStore = StoreApi<TransformState>;

export function createTransformStore(): TransformStore {
  return createStore<TransformState>((set, get) => ({
    activeOperation: 'translate',
    isModal: false,
    axisConstraint: null,
    planeConstraint: null,
    numericInput: '',
    orientation: 'global',
    previewPositions: null,
    initialPositions: null,
    draggedHandle: null,
    hoveredHandle: null,

    setActiveOperation: (activeOperation) => set({ activeOperation }),
    setOrientation: (orientation) => set({ orientation }),

    startOperation: (initialPositions, options = {}) =>
      set({
        initialPositions,
        previewPositions: null,
        isModal: options.isModal ?? false,
        draggedHandle: options.draggedHandle ?? null,
        axisConstraint: null,
        planeConstraint: null,
        numericInput: '',
      }),

    setPreview: (previewPositions) => set({ previewPositions }),

    setAxisConstraint: (axisConstraint) =>
      set({ axisConstraint, planeConstraint: null, numericInput: '' }),
    setPlaneConstraint: (planeConstraint) =>
      set({ planeConstraint, axisConstraint: null, numericInput: '' }),

    setNumericInput: (numericInput) => set({ numericInput }),
    appendNumeric: (char) => set({ numericInput: get().numericInput + char }),
    backspaceNumeric: () => set({ numericInput: get().numericInput.slice(0, -1) }),

    setHoveredHandle: (hoveredHandle) => set({ hoveredHandle }),

    endOperation: () =>
      set({
        isModal: false,
        axisConstraint: null,
        planeConstraint: null,
        numericInput: '',
        previewPositions: null,
        initialPositions: null,
        draggedHandle: null,
      }),
  }));
}
