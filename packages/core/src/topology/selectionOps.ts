import type { EditMode, SelectionState } from '../mesh';
import type { EdgeTable } from './edges';
import { capFaces } from './fanCap';
import { selectEdgeLoop, selectFaceRing } from './edgeLoop';
import type { VertexWeldMap } from './weldVertices';

export type SelectionModifier = 'set' | 'toggle';

export type PickTarget =
  | { type: 'face'; faceIndex: number; startEdgeKey?: string }
  | { type: 'edge'; edgeKey: string }
  | { type: 'vertex'; vertexIndex: number };

/** Пустое выделение; режим по умолчанию — 'face' (решение этапа 2) */
export function emptySelection(mode: EditMode = 'face'): SelectionState {
  return {
    mode,
    selectedFaces: new Set(),
    selectedEdges: new Set(),
    selectedVertices: new Set(),
  };
}

/** Глубокая копия выделения (Set-ы копируются) */
export function cloneSelection(prev: SelectionState): SelectionState {
  return {
    mode: prev.mode,
    selectedFaces: new Set(prev.selectedFaces),
    selectedEdges: new Set(prev.selectedEdges),
    selectedVertices: new Set(prev.selectedVertices),
  };
}

function toggleSet<T>(set: Set<T>, value: T): void {
  if (set.has(value)) set.delete(value);
  else set.add(value);
}

/**
 * Разворачивает грань в выделяемую группу:
 *  - квад — саму грань и её копланарного близнеца (если есть);
 *  - иначе весь торец (плоский веер-крышку цилиндра/конуса), если грань
 *    принадлежит вееру — эмуляция выделения n-gon'а, как в Blender;
 *  - иначе одиночный треугольник.
 * Квад и веер взаимоисключающие: клинья веера не спариваются в квады
 * (см. extractEdges).
 */
function faceGroup(
  faceIndex: number,
  quadMate: Int32Array | null | undefined,
  table: EdgeTable | null | undefined,
): number[] {
  const mate = quadMate ? quadMate[faceIndex] : -1;
  if (mate >= 0 && mate !== faceIndex) return [faceIndex, mate];
  if (table) {
    const cap = capFaces(table, faceIndex);
    if (cap && cap.length > 1) return cap;
  }
  return [faceIndex];
}

function addTo(
  selection: SelectionState,
  target: PickTarget,
  quadMate: Int32Array | null | undefined,
  table: EdgeTable | null | undefined,
): void {
  if (target.type === 'face') {
    for (const face of faceGroup(target.faceIndex, quadMate, table)) {
      selection.selectedFaces.add(face);
    }
  } else if (target.type === 'edge') {
    selection.selectedEdges.add(target.edgeKey);
  } else {
    selection.selectedVertices.add(target.vertexIndex);
  }
}

function toggleIn(
  selection: SelectionState,
  target: PickTarget,
  quadMate: Int32Array | null | undefined,
  table: EdgeTable | null | undefined,
): void {
  if (target.type === 'face') {
    const faces = faceGroup(target.faceIndex, quadMate, table);
    if (selection.selectedFaces.has(target.faceIndex)) {
      for (const face of faces) selection.selectedFaces.delete(face);
    } else {
      for (const face of faces) selection.selectedFaces.add(face);
    }
  } else if (target.type === 'edge') {
    toggleSet(selection.selectedEdges, target.edgeKey);
  } else {
    toggleSet(selection.selectedVertices, target.vertexIndex);
  }
}

/**
 * Выделение одиночного элемента.
 * 'set' — заменить всё выделение элементом (простой клик),
 * 'toggle' — добавить/убрать из текущего (Shift+клик).
 * Поле mode заполняется типом последнего выделенного элемента.
 * Для граней указывается карта квадов (quadMate из EdgeTable) и
 * опционально сама таблица — грань выделяется/снимается целиком
 * квадом из двух треугольников, а треугольник торца (веера крышки) —
 * целиком веером (всеми треугольниками торца).
 */
export function applyPick(
  prev: SelectionState,
  target: PickTarget,
  modifier: SelectionModifier = 'set',
  quadMate: Int32Array | null = null,
  table: EdgeTable | null = null,
): SelectionState {
  if (modifier === 'set') {
    const next = emptySelection(target.type);
    addTo(next, target, quadMate, table);
    return next;
  }
  const next = cloneSelection(prev);
  next.mode = target.type;
  toggleIn(next, target, quadMate, table);
  return next;
}

/**
 * Alt+клик по ребру: выделяет edge loop — цепочку соприкасающихся
 * рёбер (см. selectEdgeLoop). При toggle, если весь цикл уже выделен —
 * снимает его, иначе добавляет.
 */
export function applyEdgeLoopPick(
  prev: SelectionState,
  key: string,
  table: EdgeTable,
  modifier: SelectionModifier = 'set',
): SelectionState {
  const loop = selectEdgeLoop(table, key);
  if (loop.size === 0) return applyPick(prev, { type: 'edge', edgeKey: key }, modifier);

  if (modifier === 'set') {
    return {
      mode: 'edge',
      selectedFaces: new Set(),
      selectedEdges: loop,
      selectedVertices: new Set(),
    };
  }
  const next = cloneSelection(prev);
  next.mode = 'edge';
  let allSelected = true;
  for (const edge of loop) {
    if (!next.selectedEdges.has(edge)) {
      allSelected = false;
      break;
    }
  }
  for (const edge of loop) {
    if (allSelected) next.selectedEdges.delete(edge);
    else next.selectedEdges.add(edge);
  }
  return next;
}

/**
 * Alt+клик по грани: выделяет кольцо граней — полосу соприкасающихся
 * квадов (см. selectFaceRing). `startEdgeKey` — граничное ребро квада,
 * задающее направление кольца; выбирается по месту клика (ближайшее к
 * курсору граничное ребро квада). При toggle, если всё кольцо уже
 * выделено — снимает его, иначе добавляет.
 */
export function applyFaceRingPick(
  prev: SelectionState,
  faceIndex: number,
  table: EdgeTable,
  modifier: SelectionModifier = 'set',
  startEdgeKey?: string,
): SelectionState {
  const ring = selectFaceRing(table, faceIndex, startEdgeKey);
  if (ring.size === 0) {
    return applyPick(prev, { type: 'face', faceIndex }, modifier, table.quadMate, table);
  }

  if (modifier === 'set') {
    return {
      mode: 'face',
      selectedFaces: ring,
      selectedEdges: new Set(),
      selectedVertices: new Set(),
    };
  }
  const next = cloneSelection(prev);
  next.mode = 'face';
  let allSelected = true;
  for (const face of ring) {
    if (!next.selectedFaces.has(face)) {
      allSelected = false;
      break;
    }
  }
  for (const face of ring) {
    if (allSelected) next.selectedFaces.delete(face);
    else next.selectedFaces.add(face);
  }
  return next;
}

/** Выделить всё (A): все грани, рёбра и логические вершины */
export function selectAll(
  prev: SelectionState,
  table: EdgeTable,
  weld: VertexWeldMap,
): SelectionState {
  const faces = new Set<number>();
  for (let face = 0; face < table.faceEdges.length; face++) faces.add(face);
  const vertices = new Set<number>();
  for (let v = 0; v < weld.logicalCount; v++) vertices.add(v);
  return {
    mode: prev.mode,
    selectedFaces: faces,
    selectedEdges: new Set(table.edges.keys()),
    selectedVertices: vertices,
  };
}

/** Снять всё выделение (Alt+A или Esc), mode сохраняется */
export function clearSelection(prev: SelectionState): SelectionState {
  return emptySelection(prev.mode);
}