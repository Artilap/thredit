import { type CSSProperties } from 'react';
import { TEXTS } from './uiTexts';

interface SurfaceDropdownProps {
  /** Включён ли двусторонний рендер поверхностей */
  doubleSided: boolean;
  /** Прозрачность поверхностей, 0..100 (%): 0 — непрозрачно, 100 — прозрачно */
  transparencyPercent: number;
  onDoubleSidedChange: (value: boolean) => void;
  onTransparencyPercentChange: (value: number) => void;
}

const detailsStyle: CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  background: 'rgba(20, 20, 24, 0.8)',
  color: '#e8e8ec',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  pointerEvents: 'auto',
  userSelect: 'none',
};

/** display: flex убирает браузерный маркер details/summary */
const summaryStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  cursor: 'pointer',
  minHeight: 32,
};

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 32,
  marginTop: 8,
  cursor: 'pointer',
};

const sliderStyle: CSSProperties = {
  flex: 1,
  minWidth: 120,
  minHeight: 32,
  accentColor: '#8a8f98',
  cursor: 'pointer',
};

const valueStyle: CSSProperties = {
  minWidth: 38,
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  cursor: 'default',
};

/**
 * Выпадающий контрол «Поверхность»: чекбокс «Двусторонняя»
 * и ползунок «Прозрачность, %». Нативный details/summary —
 * доступен с клавиатуры (Tab/Enter/Esc) без дополнительного кода.
 */
export function SurfaceDropdown({
  doubleSided,
  transparencyPercent,
  onDoubleSidedChange,
  onTransparencyPercentChange,
}: SurfaceDropdownProps) {
  return (
    <details style={detailsStyle}>
      <summary style={summaryStyle}>{TEXTS.surfaceLabel}</summary>
      <label style={rowStyle}>
        <input
          type="checkbox"
          checked={doubleSided}
          onChange={(event) => onDoubleSidedChange(event.target.checked)}
          style={{ width: 16, height: 16, cursor: 'pointer' }}
        />
        {TEXTS.doubleSidedLabel}
      </label>
      <label style={rowStyle}>
        {TEXTS.opacityLabel}
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={transparencyPercent}
          onChange={(event) => onTransparencyPercentChange(Number(event.target.value))}
          style={sliderStyle}
          aria-label={TEXTS.opacityLabel}
        />
        <span style={valueStyle}>{transparencyPercent}%</span>
      </label>
    </details>
  );
}
