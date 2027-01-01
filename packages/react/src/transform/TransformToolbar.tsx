import { useEditorStore } from '../MeshEditorProvider';
import { useTransformStore, useTransformStoreApi } from './TransformStoreContext';
import { TOOLBAR_TEXTS } from './toolbarTexts';
import type { TransformOperation, TransformOrientation } from './transformStore';

const OPERATIONS: readonly TransformOperation[] = ['translate', 'scale', 'rotate'];
const ORIENTATIONS: readonly TransformOrientation[] = ['global', 'local'];

// Верхний центр: слева сверху — селектор фигуры демо-приложения,
// справа — гизмо навигации камерой.
const TOOLBAR_STYLE: React.CSSProperties = {
  position: 'absolute',
  top: 8,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
  alignItems: 'stretch',
  gap: 4,
  padding: 4,
  borderRadius: 8,
  background: 'rgba(20, 20, 24, 0.85)',
  userSelect: 'none',
  zIndex: 10,
};

const BUTTON_BASE: React.CSSProperties = {
  minWidth: 32,
  minHeight: 32,
  padding: '0 10px',
  border: 'none',
  borderRadius: 5,
  background: 'transparent',
  color: '#bbbbbb',
  font: '600 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace',
  cursor: 'pointer',
};

const BUTTON_ACTIVE: React.CSSProperties = {
  ...BUTTON_BASE,
  background: '#5c8dff',
  color: '#ffffff',
};

const DISABLED_OPACITY: React.CSSProperties = { opacity: 0.45, cursor: 'default' };

const DIVIDER_STYLE: React.CSSProperties = {
  width: 1,
  margin: '2px 4px',
  background: 'rgba(255, 255, 255, 0.15)',
};

interface ToolbarButtonProps {
  label: string;
  active: boolean;
  disabled: boolean;
  title?: string;
  onClick: () => void;
}

function ToolbarButton({ label, active, disabled, title, onClick }: ToolbarButtonProps) {
  const style = disabled
    ? { ...(active ? BUTTON_ACTIVE : BUTTON_BASE), ...DISABLED_OPACITY }
    : active
      ? BUTTON_ACTIVE
      : BUTTON_BASE;
  return (
    <button
      type="button"
      style={style}
      aria-pressed={active}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/**
 * Панель инструментов трансформации (поверх вьюпорта): переключение
 * постоянно отображаемой операции gizmo (Move/Scale/Rotate) и ориентации
 * осей (Global/Local, дублируется клавишей «,»). Во время операции
 * (модальный режим или перетаскивание ручки) кнопки неактивны.
 *
 * Панель показывается только при непустом выделении: без выделения
 * трансформации и ориентация осей бессмысленны. Hover-подсветка панель
 * не открывает — только реальное выделение (клик/Shift+клик/A).
 */
export function TransformToolbar() {
  const activeOperation = useTransformStore((state) => state.activeOperation);
  const orientation = useTransformStore((state) => state.orientation);
  const isActive = useTransformStore((state) => state.isActive);
  const selection = useEditorStore((state) => state.selection);
  const store = useTransformStoreApi();

  const hasSelection =
    selection.selectedFaces.size > 0 ||
    selection.selectedEdges.size > 0 ||
    selection.selectedVertices.size > 0;
  if (!hasSelection) return null;

  return (
    <div style={TOOLBAR_STYLE} role="toolbar" aria-label={TOOLBAR_TEXTS.label}>
      {OPERATIONS.map((operation) => (
        <ToolbarButton
          key={operation}
          label={TOOLBAR_TEXTS.operations[operation]}
          active={activeOperation === operation}
          disabled={isActive}
          onClick={() => store.getState().setActiveOperation(operation)}
        />
      ))}
      <span style={DIVIDER_STYLE} />
      <div role="group" aria-label={TOOLBAR_TEXTS.orientationTitle} style={{ display: 'flex', gap: 4 }}>
        {ORIENTATIONS.map((value) => (
          <ToolbarButton
            key={value}
            label={TOOLBAR_TEXTS.orientations[value]}
            active={orientation === value}
            disabled={isActive}
            title={TOOLBAR_TEXTS.orientationTitle}
            onClick={() => store.getState().setOrientation(value)}
          />
        ))}
      </div>
    </div>
  );
}
