# AGENTS.md — thredit

## 1. О проекте

`thredit` — встраиваемый 3D-редактор треугольных сеток на React + Three.js.
Позволяет создавать примитивы, редактировать грани/рёбра/вершины, удалять и
разрезать грани, назначать граням цвета и текстуры. Управление — в стиле
Blender, с адаптацией под десктоп (мышь/клавиатура) и мобильные (касания).

Репозиторий приватный. Пакеты публикуются в GitHub Packages под scope `@thredit`.

## 2. Структура монорепозитория
thredit/
├── package.json # корень, private: true
├── pnpm-workspace.yaml # packages: ['packages/*']
├── tsconfig.base.json # общая конфигурация TS
├── .npmrc # реестр GitHub Packages
├── packages/
│ ├── core/ # @thredit/core — геометрия и топология (без React)
│ │ └── src/
│ │ ├── mesh.ts # EditableMesh, типы
│ │ └── topology/ # удаление, разрезание, экструзия
│ ├── react/ # @thredit/react — компоненты и хуки
│ │ └── src/
│ │ ├── MeshEditor.tsx
│ │ └── hooks/
│ └── demo/ # @thredit/demo — приватное демо на Vite

text

## 3. Технологический стек

| Уровень | Выбор |
|---|---|
| Рендеринг | `three` + `@react-three/fiber` |
| Камера | `OrbitControls` из `@react-three/drei` (кастомизируется) |
| Состояние | `zustand` |
| Gizmo | `PivotControls` или собственный |
| Пикинг | `THREE.Raycaster` |
| Undo/Redo | `zundo` |
| Сборка пакетов | `tsup` (для `react`), `tsc` (для `core`) |
| Демо | Vite |
| Пакетный менеджер | pnpm (workspaces) |

## 4. Команды

```bash
pnpm install          # установка зависимостей
pnpm dev              # запуск демо (packages/demo)
pnpm build            # сборка всех пакетов
pnpm type-check       # проверка типов во всех пакетах
pnpm --filter @thredit/core build   # сборка одного пакета
Перед каждым коммитом обязательно:

bash
pnpm type-check
pnpm build
5. Правила работы с зависимостями
Локальные пакеты (@thredit/core, @thredit/react) в других пакетах
указываются только через "workspace:*". Никогда не используйте номер версии
для локальных пакетов — pnpm попытается загрузить их из реестра и получит 404.

Внешние пакеты (typescript, three, react, zustand и т.д.)
указываются обычными версиями ("^5.5.0"). Никогда не используйте
workspace:* для внешних пакетов — pnpm выдаст ERR_PNPM_WORKSPACE_PKG_NOT_FOUND.

react, react-dom, three в @thredit/react должны быть в
peerDependencies, а не в dependencies. Библиотека не должна включать
собственную копию React.

В tsup.config.ts пакета react поле external должно содержать
['react', 'react-dom', 'three'].

Скрипты сборки (esbuild) одобряются через pnpm approve-builds и
фиксируются в pnpm-workspace.yaml в секции allowBuilds.

6. Модель данных
Единый формат геометрии — неиндексированная BufferGeometry
(geometry.toNonIndexed()). Встроенные BoxGeometry и т.п. нельзя
редактировать напрямую — только после конвертации.

ts
interface EditableMesh {
  id: string;
  positions: Float32Array;      // 3 float на вершину, 3 вершины на грань
  colors: Float32Array | null;  // RGB на вершину
  uvs: Float32Array | null;     // UV на вершину
  faceMaterials: Map<number, FaceMaterial>;
}

type EditMode = 'object' | 'vertex' | 'edge' | 'face';

interface SelectionState {
  mode: EditMode;
  selectedFaces: Set<number>;
  selectedEdges: Set<string>;    // "v1-v2", отсортировано
  selectedVertices: Set<number>;
}
Одна и та же логическая вершина в неиндексированной геометрии имеет несколько
копий (по одной на грань). Необходима карта объединения вершин по
координатам — для выделения рёбер и совместного преобразования.

7. Соглашения кода
TypeScript strict mode, без any (допустим unknown с последующим сужением).

Топологические операции — чистые функции в
packages/core/src/topology/, сигнатура:
(mesh: EditableMesh, ...args) => EditableMesh (иммутабельно, без мутации
входных данных).

React-компоненты отвечают только за рендеринг и привязку событий. Бизнес-логика
— в core или в хуках.

Логика пикинга инкапсулируется в хуке usePicking.

Состояние выделения — Set. Перед трансформацией — глубокая копия positions.

Именование файлов: компоненты — PascalCase.tsx, хуки — useXxx.ts,
утилиты — camelCase.ts.

8. Запреты
Не редактировать встроенные BoxGeometry/SphereGeometry напрямую.

Не выполнять raycast внутри useFrame — только в обработчиках событий
или с троттлингом ≥ 50 мс.

Не создавать отдельный Mesh на каждую грань — использовать
geometry.groups + массив материалов.

Не коммитить node_modules/, dist/, .env, токены.

Не использовать workspace:* для внешних пакетов и номера версий для
локальных.

Не пропускать этапы реализации (см. раздел 9).

9. Порядок этапов реализации
Строго по порядку. После завершения этапа — запустить pnpm dev, проверить
в демо, затем переходить к следующему.

Этап	Содержание	Пакеты
0	Каркас + интерфейс встраивания <MeshEditor />	все
1	Рендеринг + камера в стиле Blender (мышь/касания)	react
2	Режимы Object/Vertex/Edge/Face + выделение	react, core
3	Gizmo трансформации (G/S/R, ограничения по осям)	react
4	Топология: удаление, разрезание, экструзия	core
5	Материалы и текстуры на уровне граней	react
6	Undo/Redo (zundo) + экспорт/импорт	core, react
7	Мобильная адаптация + оптимизация	react
Не пропускать этап 1 (управление камерой) в пользу системы выделения.

10. Управление (Blender-стиль)
Десктоп - поддержка в том числе и клавиатуры Mac
Действие	Привязка
Вращение вида	СКМ + drag
Панорамирование	Shift + СКМ + drag
Масштаб	Колесо
Фокус на выделенном	Numpad .
Орто/перспектива	Numpad5
Object ↔ Edit	Tab
Вершины / Рёбра / Грани	1 / 2 / 3
Перемещение / Масштаб / Поворот	G / S / R
Ограничение по оси	X / Y / Z после G/S/R
Ограничение по плоскости	Shift+X/Y/Z
Точное значение	ввод числа после G/S/R
Подтвердить / Отменить	клик / Esc
Добавить к выделению	Shift + клик
Цикл	Alt + клик
Рамка выделения	B
Удалить	X
Экструзия	E
Undo / Redo	Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z
Касания
Жест	Действие
Один палец + drag	Вращение вида
Щипок двумя пальцами	Масштаб
Два пальца + drag	Панорамирование
Двойной тап	Фокус на выделенном
Тап	Выделить
Долгое нажатие	Контекстное меню
11. Ключевые технические решения
Пикинг рёбер/вершин на мобильных — через геометрию-прокси
(InstancedMesh), а не попиксельную проверку луча по каждой вершине.

Разрезание на этапе 4 — сначала плоскостью (математически
контролируемо), произвольный ломаный разрез — как расширение.

Текстуры на гранях — вариант A: geometry.groups + массив материалов
(при контролируемом числе граней). Вариант B (атлас) — если граней много.

Undo — zundo, глубина истории ≤ 50 шагов; для больших сеток —
инкрементальные снимки.

Производительность — обновлять attribute.needsUpdate = true, не
пересоздавать BufferGeometry целиком.

12. Публикация
Пакеты @thredit/core и @thredit/react публикуются в GitHub Packages.
Видимость пакета наследуется от приватного репозитория.

bash
export NODE_AUTH_TOKEN=<PAT с правами write:packages>
cd packages/core && npm publish
cd ../react && npm publish

## File Size Limits
- Maximum file length: 300 lines (soft limit), 500 lines (hard limit)
- If a file exceeds 300 lines, split it into modules by responsibility
- One file = one responsibility (SRP)
- Never append new logic to a file that is already >300 lines — create a new module
- Component files: max 200 lines; extract hooks/utils/subcomponents
- Store files: one store per file, max 250 lines
- Utility files: group by domain, max 150 lines per file

## Modularity
- Before adding code, check the target file size. If >300 lines, propose a split first
- Prefer creating a new file over extending an existing one when logic is new
- Every module must have a single clear export surface
- Use barrel files (`index.ts`) to re-export public API of a module

## Build/Lint Commands
- `yarn build` - Build production version (copy .env.production.example to .env.production first)
- `yarn dev` - Start development server
- `yarn lint` - Run ESLint on src/
- `yarn format` - Format code with Prettier
- `yarn format-check` - Check code formatting with Prettier

## Code Style Guidelines
- Single quotes for strings (Prettier config)
- React with JSX syntax (TypeScript config)
- Strict null checks enabled (TypeScript config)
- No implicit any types (TypeScript config)
- Custom path aliases: @app/*, @assets/*, @styles/* (TypeScript config)
- Override: Allow `require()` statements (ESLint rule @typescript-eslint/no-var-requires: 0)
- Override: Disable strict boolean expressions (ESLint rule @typescript-eslint/strict-boolean-expressions: 0)

## Project-Specific Patterns
- Architecture follows Flux/Redux pattern with MobX for state management
- Application split between main thread (UI) and web workers (heavy computations)
- Communication between main thread and web workers via postMessage
- Graph data processing happens in web worker to avoid blocking UI
- Extensive use of MobX observables and reactions for state management

## Documentation
- After any changes to the project, add a description in DOC/history.doc
- Keep the README.md file up to date
- After each task, print a brief one-sentence summary of changes since the last commit

## Other
- All global variables must be in a separate JS file.
- All UI texts must be in a separate JS file.
- The program version must update automatically: revision on `yarn dev`, third digit of version on `yarn build`. First and second digits are manual.
- Object properties and application settings must be saved to browser local storage and restored on the next application load.
- UI controls must be as convenient as possible on both PC and mobile devices.
- Keyboard support must work on both Windows and Mac.
- When running on mobile devices, tooltips on hover must be offset so they are visible above the user's finger.
- Never make commits on my behalf!

## Error Handling
- Never swallow errors silently — always log or rethrow with context
- Use a centralized error logger (e.g., `@app/utils/logger.ts`)
- Web worker errors must be caught and forwarded to the main thread via postMessage
- User-facing errors must show a localized, human-readable message — never raw stack traces
- Add error boundaries around major UI subtrees
- Log levels: debug (dev only), info, warn, error

## Performance
- Avoid blocking the main thread — offload heavy computations to web workers
- Use `React.memo`, `useMemo`, and `useCallback` where profiling shows benefit
- Debounce/throttle high-frequency events (resize, scroll, input)
- Lazy-load routes and heavy components with `React.lazy` + `Suspense`
- Bundle size budget: monitor with `yarn build --analyze` (if configured)
- Avoid unnecessary MobX reactions — use `reaction` with explicit dependencies
- Prefer `observer` components only where observables are actually read

## Accessibility
- All interactive elements must be keyboard-accessible (Tab, Enter, Escape, Arrow keys)
- Use semantic HTML elements before ARIA roles
- Maintain visible focus indicators
- All images must have `alt` text; decorative images use `alt=""`
- Color contrast must meet WCAG AA (4.5:1 for text)
- Screen reader announcements for dynamic content changes
- Test with keyboard-only navigation on both Windows and Mac

## Responsive Design
- Mobile-first CSS; breakpoints defined in `@styles/breakpoints.ts`
- Touch targets minimum 32×32px
- Tooltips/popovers must reposition to stay visible above the user's finger on touch devices
- Test on: mobile portrait, mobile landscape, tablet, desktop, wide desktop
- Avoid hover-only interactions — provide touch equivalents
- Respect `prefers-reduced-motion` for animations

## State Management Rules
- One store per domain concern; avoid a single monolithic store
- Stores must be plain classes with `makeObservable` / `makeAutoObservable`
- Never mutate observables outside actions (`enforceActions: 'always'`)
- Use `computed` for derived values — never store derived state
- Persist only serializable state to localStorage; use a dedicated persistence layer
- Reactions must be disposed when components unmount
- Avoid `runInAction` in components — keep mutations in store actions

## Web Worker Communication
- Define a typed message protocol in `@app/workers/protocol.ts`
- Every message must have `{ id, type, payload }` shape
- Use request/response correlation via `id` for async calls
- Handle worker errors and forward them to the main thread
- Never transfer large objects by structured clone when `Transferable` (ArrayBuffer, etc.) is possible
- Document each message type and its payload in the protocol file

## Security
- Never commit secrets, API keys, or `.env` files — only `.env.*.example`
- Sanitize all user input before rendering (avoid `dangerouslySetInnerHTML`)
- Validate data received from web workers and external sources
- Use `Content-Security-Policy` headers in production
- Avoid `eval()` and `new Function()`
- Dependencies must be audited (`yarn audit`) before release

## Dependencies
- Prefer existing dependencies over adding new ones
- Before adding a dependency: check bundle size, maintenance status, license
- Pin exact versions for critical deps; use caret for others
- Run `yarn audit` and `yarn outdated` periodically
- Document any non-obvious dependency in README or DOC/
- Remove unused dependencies promptly

## Environment Configuration
- All env vars must be prefixed with `VITE_` (or `REACT_APP_` / `NEXT_PUBLIC_`) as applicable
- Provide `.env.development.example` and `.env.production.example`
- Never hardcode environment-specific values in source code
- Feature flags must be configurable via env vars, not code edits
- Document all env vars in README with defaults and purpose

## Internationalization
- All UI strings must go through the i18n layer — never hardcode text in components
- Text files live in a dedicated JS/TS file (per project rule)
- Use ICU message format for pluralization and interpolation
- Support RTL layouts if any target language requires it
- Never concatenate translated strings — use parameterized messages
- Date/number formatting must use `Intl.*` APIs, not manual formatting

## PR / Code Review Checklist
- [ ] Lint and format checks pass
- [ ] Tests added/updated for new behavior
- [ ] DOC/history.doc updated
- [ ] README.md updated if public API or setup changed
- [ ] No secrets or `.env` files committed
- [ ] Mobile and desktop behavior verified
- [ ] Keyboard navigation verified (Windows + Mac)
- [ ] Web worker messages typed and documented
- [ ] localStorage keys namespaced and versioned
- [ ] No console.log left in production code

## Debugging
- Use the logger utility, not `console.log`, in committed code
- Dev-only debug flags must be gated behind `import.meta.env.DEV` (or equivalent)
- Web worker debugging: use `postMessage` logging or browser DevTools worker inspector
- MobX debugging: use `mobx-devtools` in development only
- Never leave breakpoints or `debugger` statements in committed code

## Local Storage
- All keys must be namespaced: `app:<domain>:<key>`
- Include a schema version: `app:settings:v1`
- Provide migration logic when schema changes
- Wrap all localStorage access in try/catch (private browsing, quota errors)
- Never store sensitive data (tokens, PII) in localStorage
- Centralize persistence logic in a dedicated module

## Versioning
- Version format: `MAJOR.MINOR.PATCH`
- MAJOR and MINOR are manual (breaking / feature changes)
- PATCH auto-increments on `yarn build`
- Dev builds append revision: `MAJOR.MINOR.PATCH-dev.<revision>`
- Version must be displayed in the UI (e.g., settings/about screen)
- Tag releases in git: `vMAJOR.MINOR.PATCH`