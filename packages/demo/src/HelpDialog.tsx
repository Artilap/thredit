import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { TEXTS } from './uiTexts';

const buttonStyle: CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  background: 'rgba(20, 20, 24, 0.8)',
  color: '#e8e8ec',
  fontFamily: 'system-ui, sans-serif',
  fontSize: 13,
  border: '1px solid #44444c',
  cursor: 'pointer',
  pointerEvents: 'auto',
  userSelect: 'none',
};

const backdropStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0, 0, 0, 0.55)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  zIndex: 100,
  pointerEvents: 'auto',
};

const panelStyle: CSSProperties = {
  background: '#1f1f26',
  color: '#e8e8ec',
  fontFamily: 'system-ui, sans-serif',
  borderRadius: 12,
  maxWidth: 560,
  width: '100%',
  maxHeight: '85vh',
  overflowY: 'auto',
  padding: '16px 20px',
  boxShadow: '0 12px 40px rgba(0, 0, 0, 0.5)',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  marginBottom: 8,
};

const titleStyle: CSSProperties = {
  margin: 0,
  fontSize: 18,
  fontWeight: 600,
};

const closeButtonStyle: CSSProperties = {
  background: 'transparent',
  color: '#e8e8ec',
  border: '1px solid #44444c',
  borderRadius: 8,
  width: 32,
  height: 32,
  fontSize: 18,
  lineHeight: 1,
  cursor: 'pointer',
  flexShrink: 0,
};

const sectionTitleStyle: CSSProperties = {
  margin: '14px 0 6px',
  fontSize: 14,
  fontWeight: 600,
  color: '#9a9aa4',
  textTransform: 'uppercase',
  letterSpacing: 0.5,
};

const listStyle: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: 'none',
};

const rowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 16,
  padding: '3px 0',
  fontSize: 13,
};

const keysStyle: CSSProperties = {
  color: '#f0f0f4',
  whiteSpace: 'nowrap',
  fontWeight: 500,
};

const actionStyle: CSSProperties = {
  color: '#b8b8c0',
  textAlign: 'right',
};

/**
 * Кнопка «Справка» + модальное окно со справкой по управлению.
 * Открытие: кнопка или F1. Закрытие: ×, Esc или клик по фону.
 */
export function HelpDialog() {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setOpen(false), []);

  // F1 — открытие/закрытие справки (глобально)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F1') {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Esc — закрытие открытого окна; фокус на кнопку × для клавиатурной навигации
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    closeRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        style={buttonStyle}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {TEXTS.helpButton} (F1)
      </button>
      {open && (
        <div
          style={backdropStyle}
          onClick={close}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={TEXTS.helpTitle}
            style={panelStyle}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={headerStyle}>
              <h2 style={titleStyle}>{TEXTS.helpTitle}</h2>
              <button
                ref={closeRef}
                type="button"
                style={closeButtonStyle}
                onClick={close}
                aria-label={TEXTS.helpClose}
              >
                ×
              </button>
            </div>
            {TEXTS.helpSections.map((section) => (
              <section key={section.title}>
                <h3 style={sectionTitleStyle}>{section.title}</h3>
                <ul style={listStyle}>
                  {section.items.map((item) => (
                    <li key={item.keys} style={rowStyle}>
                      <span style={keysStyle}>{item.keys}</span>
                      <span style={actionStyle}>{item.action}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
