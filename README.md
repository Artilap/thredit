# thredit

**thredit** — встраиваемый 3D-редактор треугольных сеток на **React + Three.js**.
Позволяет создавать примитивы и редактировать сетку на уровне **граней / рёбер / вершин**:
изменение размера отдельного ребра или грани, удаление, разрезание, экструзия,
назначение отдельной грани собственного цвета или текстуры.

Логика взаимодействия — в стиле **Blender**, с адаптацией под десктоп
(мышь/клавиатура) и мобильные устройства (касания).

## Возможности

- 🧊 **Примитивы** — создание базовых форм (куб, сфера и т.д.) с автоматической
  конвертацией в редактируемый неиндексированный формат
- ✏️ **Режимы редактирования** — Object / Vertex / Edge / Face, как в Blender
- 🎯 **Выделение** — клик, Shift+клик (добавление), Alt+клик (цикл), рамка (`B`)
- 🔀 **Трансформации** — перемещение / масштаб / поворот (`G` / `S` / `R`),
  ограничение по осям и плоскостям, ввод точного значения
- 🔪 **Топологические операции** — удаление, разрезание (плоскостью),
  экструзия граней
- 🎨 **Материалы на уровне граней** — цвет каждой грани (vertex colors) и
  текстуры (geometry.groups + массив материалов)
- ↩️ **Undo / Redo** — история операций через `zundo` (глубина ≤ 50 шагов)
- 💾 **Экспорт / импорт** — сериализация в JSON
- 🧭 **Гизмо навигации камерой** — виджет с осями X/Y/Z в углу вьюпорта:
  клик по букве оси — анимированный переход к ортографическому виду, клик по
  центральному кубу — переключение орто/перспектива, двойной клик по виджету —
  перемещение в следующий угол экрана по часовой стрелке
- 📱 **Мобильная адаптация** — touch-жесты, пикинг через геометрию-прокси

> ⚠️ Проект в активной разработке. Реализуется поэтапно — см.
> [Этапы разработки](#этапы-разработки).

## Структура монорепозитория

```
thredit/
├── package.json          # корень монорепозитория (private)
├── pnpm-workspace.yaml   # packages: ['packages/*']
├── tsconfig.base.json    # общая конфигурация TypeScript
├── DOC/
│   └── task.md           # техническое задание
└── packages/
    ├── core/             # @thredit/core — геометрия и топология (без React)
    │   └── src/
    │       ├── mesh.ts   # EditableMesh, типы
    │       └── topology/ # удаление, разрезание, экструзия
    ├── react/            # @thredit/react — компоненты и хуки
    │   └── src/
    │       ├── MeshEditor.tsx
    │       └── hooks/
    └── demo/             # @thredit/demo — демо-приложение на Vite
```

| Пакет | Назначение | Сборка |
|---|---|---|
| [`@thredit/core`](packages/core) | Чистые функции топологических операций, типы геометрии. Не зависит от React | `tsc` |
| [`@thredit/react`](packages/react) | Компонент `<MeshEditor />`, хуки (пикинг, трансформации, undo/redo) | `tsup` |
| [`@thredit/demo`](packages/demo) | Приватное демо-приложение для разработки и проверки | Vite |

## Технологический стек

| Уровень | Технология |
|---|---|
| Рендеринг | `three` + `@react-three/fiber` |
| Камера | `OrbitControls` из `@react-three/drei` (кастомизируемый) |
| Состояние | `zustand` (+ `zundo` для undo/redo) |
| Gizmo | `PivotControls` из `@react-three/drei` или собственный |
| Пикинг | `THREE.Raycaster` |
| Пакетный менеджер | pnpm (workspaces) |


## Быстрый старт

Требуется **Node.js** и **pnpm**.

```bash
# клонировать репозиторий
git clone <repo-url>
cd thredit

# установить зависимости
pnpm install

# запустить демо (packages/demo)
pnpm dev

# сборка всех пакетов
pnpm build

# проверка типов во всех пакетах
pnpm type-check
```

Сборка одного пакета:

```bash
pnpm --filter @thredit/core build
pnpm --filter @thredit/react build
```

## Использование

### Установка

Пакеты `@thredit/core` и `@thredit/react` публикуются в **GitHub Packages**
под scope `@thredit`. Настройте `.npmrc`:

```
@thredit:registry=https://npm.pkg.github.com
```

и передайте PAT с правами `read:packages`:

```bash
export NODE_AUTH_TOKEN=<your-token>
pnpm install @thredit/react @thredit/core
```

### Встраивание в приложение

```tsx
import { MeshEditor } from '@thredit/react';

<MeshEditor
  initialGeometry="box"            // или передать THREE.BufferGeometry
  onGeometryChange={(geo) => {}}
  onSelectionChange={(sel) => {}}
  theme="dark"
  enableUndoRedo
  gizmo                            // гизмо навигации камерой (по умолчанию включено)
  gizmoCorner="top-right"          // top-left | top-right | bottom-left | bottom-right
/>
```

`react`, `react-dom` и `three` — peer-зависимости библиотеки
(`react >= 18`, `three >= 0.160`), собственная копия React в пакет не включается.

## Модель данных

Единый формат геометрии — **неиндексированная `BufferGeometry`**
(`geometry.toNonIndexed()`). Встроенные `BoxGeometry`, `SphereGeometry` и т.п.
нельзя редактировать напрямую — только после конвертации.

```ts
interface EditableMesh {
  id: string;
  positions: Float32Array;      // 3 float на вершину, 3 вершины на грань
  colors: Float32Array | null;  // RGB на вершину
  uvs: Float32Array | null;     // UV на вершину
  faceMaterials: Map<number, FaceMaterial>; // faceIndex → материал/текстура
}

type EditMode = 'object' | 'vertex' | 'edge' | 'face';

interface SelectionState {
  mode: EditMode;
  selectedFaces: Set<number>;
  selectedEdges: Set<string>;    // "v1-v2", отсортировано
  selectedVertices: Set<number>;
}
```

Одна логическая вершина в неиндексированной геометрии имеет несколько копий
(по одной на грань). Для выделения рёбер и совместного преобразования
используется карта объединения вершин по координатам.

## Управление (Blender-стиль)

### Десктоп

| Действие | Привязка |
|---|---|
| Вращение вида | СКМ + drag |
| Панорамирование | Shift + СКМ + drag |
| Масштаб | Колесо |
| Фокус на выделенном | Numpad `.` |
| Орто / перспектива | Numpad `5` |
| Object ↔ Edit | `Tab` |
| Вершины / Рёбра / Грани | `1` / `2` / `3` |
| Перемещение / Масштаб / Поворот | `G` / `S` / `R` |
| Ограничение по оси | `X` / `Y` / `Z` после G/S/R |
| Ограничение по плоскости | Shift + `X`/`Y`/`Z` |
| Точное значение | ввод числа после G/S/R |
| Подтвердить / Отменить | клик / `Esc` |
| Добавить к выделению | Shift + клик |
| Цикл | Alt + клик |
| Рамка выделения | `B` |
| Удалить | `X` |
| Экструзия | `E` |
| Undo / Redo | Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z |

### Касания (mobile)

| Жест | Действие |
|---|---|
| Один палец + drag | Вращение вида |
| Щипок двумя пальцами | Масштаб |
| Два пальца + drag | Панорамирование |
| Двойной тап | Фокус на выделенном |
| Тап | Выделить |
| Долгое нажатие | Контекстное меню |

## Этапы разработки

| Этап | Содержание | Пакеты | Статус |
|---|---|---|---|
| 0 | Каркас + интерфейс встраивания `<MeshEditor />` | все | ✅ готово |
| 1 | Рендеринг + камера в стиле Blender (мышь/касания) | react | ⬜ |
| 2 | Режимы Object/Vertex/Edge/Face + выделение | react, core | ⬜ |
| 3 | Gizmo трансформации (G/S/R, ограничения по осям) | react | ⬜ |
| 4 | Топология: удаление, разрезание, экструзия | core | ⬜ |
| 5 | Материалы и текстуры на уровне граней | react | ⬜ |
| 6 | Undo/Redo (zundo) + экспорт/импорт | core, react | ⬜ |
| 7 | Мобильная адаптация + оптимизация | react | ⬜ |

Подробное техническое задание — в [`DOC/task.md`](DOC/task.md).

## Публикация

Пакеты публикуются в GitHub Packages; видимость пакета наследуется
от приватного репозитория.

```bash
export NODE_AUTH_TOKEN=<PAT с правами write:packages>
cd packages/core && npm publish
cd ../react && npm publish
```

## Лицензия
(c) OOO "ТРИТВИН"
