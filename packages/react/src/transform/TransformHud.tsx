import { useTransformStore } from './TransformStoreContext';
import { HUD_TEXTS } from './hudTexts';

const HUD_STYLE: React.CSSProperties = {
  position: 'absolute',
  // Под панелью трансформации (верхний центр): HUD виден только в модальном
  // режиме, который возможен лишь при выделении — панель гарантированно
  // показана над ним.
  top: 52,
  left: '50%',
  transform: 'translateX(-50%)',
  padding: '4px 10px',
  borderRadius: 6,
  background: 'rgba(20, 20, 24, 0.85)',
  color: '#eeeeee',
  font: '600 13px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace',
  pointerEvents: 'none',
  userSelect: 'none',
  whiteSpace: 'nowrap',
  zIndex: 10,
};

/**
 * HUD модального режима трансформации (поверх вьюпорта): активная операция,
 * ограничение по оси/плоскости и накопленный числовой ввод, например
 * «Move X: 2.5». Не активен вне модального режима (G/S/R).
 */
export function TransformHud() {
  const isModal = useTransformStore((state) => state.isModal);
  const modalOp = useTransformStore((state) => state.modalOp);
  const activeOperation = useTransformStore((state) => state.activeOperation);
  const axisConstraint = useTransformStore((state) => state.axisConstraint);
  const planeConstraint = useTransformStore((state) => state.planeConstraint);
  const numericInput = useTransformStore((state) => state.numericInput);

  if (!isModal) return null;
  const operation = modalOp ?? activeOperation;
  const constraint = axisConstraint?.toUpperCase() ?? planeConstraint?.toUpperCase() ?? '';
  const value = numericInput ? `: ${numericInput}` : '';
  return (
    <div style={HUD_STYLE}>
      {HUD_TEXTS[operation]} {constraint}
      {value}
    </div>
  );
}
