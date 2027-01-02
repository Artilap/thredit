/** Все тексты UI демо-приложения — в одном модуле */

/** Пара «клавиши — действие» для справки */
export interface HelpItem {
  readonly keys: string;
  readonly action: string;
}

export interface HelpSection {
  readonly title: string;
  readonly items: readonly HelpItem[];
}

export const TEXTS = {
  title: 'thredit — смоук-демо',
  shapeLabel: 'Фигура',
  shapes: {
    box: 'Куб',
    sphere: 'Сфера',
    cone: 'Конус',
    cylinder: 'Цилиндр',
  },
  surfaceLabel: 'Поверхность',
  doubleSidedLabel: 'Двусторонняя',
  opacityLabel: 'Прозрачность, %',
  facesCount: 'Граней',
  edgesCount: 'Рёбер',
  verticesCount: 'Вершин',
  selectedFaces: 'Выделено граней (треугольников, квад = 2)',
  selectedEdges: 'Выделено рёбер',
  selectedVertices: 'Выделено вершин',
  hoverHint: 'Наведено',
  helpButton: 'Справка',
  helpTitle: 'Управление',
  helpClose: 'Закрыть (Esc)',
  helpSections: [
    {
      title: 'Мышь',
      items: [
        { keys: 'СКМ + drag', action: 'Вращение вида' },
        { keys: 'Shift + СКМ + drag', action: 'Панорамирование' },
        { keys: 'Колесо', action: 'Масштаб' },
        { keys: 'Наведение', action: 'Подсветка (вершина > ребро > грань)' },
        { keys: 'Клик', action: 'Выделить' },
        { keys: 'Shift + клик', action: 'Добавить/убрать из выделения' },
        { keys: 'Alt + клик по ребру', action: 'Цепочка рёбер' },
        { keys: 'Alt + клик по грани', action: 'Кольцо граней' },
        { keys: 'Гизмо: клик по букве', action: 'Вид с оси' },
        { keys: 'Гизмо: клик по кубу', action: 'Орто/перспектива' },
        { keys: 'Гизмо: двойной клик', action: 'Переместить гизмо' },
      ],
    },
    {
      title: 'Клавиатура',
      items: [
        { keys: 'G / S / R', action: 'Перемещение / масштаб / поворот' },
        { keys: 'X / Y / Z после G/S/R', action: 'Ограничение по оси' },
        { keys: 'Shift + X/Y/Z', action: 'Ограничение по плоскости' },
        { keys: '0–9, ".", "-"', action: 'Точное значение трансформации' },
        { keys: 'Клик / Enter', action: 'Подтвердить трансформацию' },
        { keys: 'Esc / ПКМ', action: 'Отменить трансформацию' },
        { keys: 'A', action: 'Выделить всё' },
        { keys: 'Alt + A / Esc', action: 'Снять выделение' },
        { keys: 'X', action: 'Удалить грани / dissolve рёбер' },
        { keys: 'Ctrl/Cmd + Z', action: 'Отменить (undo)' },
        { keys: 'Ctrl/Cmd + Shift + Z', action: 'Повторить (redo)' },
        { keys: 'F1', action: 'Этот справочник' },
      ],
    },
    {
      title: 'Касания',
      items: [
        { keys: 'Один палец + drag', action: 'Вращение вида' },
        { keys: 'Щипок', action: 'Масштаб' },
        { keys: 'Два пальца + drag', action: 'Панорамирование' },
        { keys: 'Тап', action: 'Выделить' },
      ],
    },
  ] as readonly HelpSection[],
} as const;

