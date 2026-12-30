/** Тексты панели инструментов трансформации (правило: UI-тексты — отдельно) */
export const TOOLBAR_TEXTS = {
  /** Доступное имя тулбара (aria-label) */
  label: 'Панель трансформации',
  /** Подсказка кнопки переключения ориентации */
  orientationTitle: 'Ориентация осей гизмо (запятая)',
  operations: {
    translate: 'Move (G)',
    scale: 'Scale (S)',
    rotate: 'Rotate (R)',
  },
  orientations: {
    global: 'Global',
    local: 'Local',
  },
} as const;
