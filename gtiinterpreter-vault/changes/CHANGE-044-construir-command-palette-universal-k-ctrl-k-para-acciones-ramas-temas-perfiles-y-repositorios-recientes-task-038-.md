---
id: CHANGE-044
timestamp: '2026-12-31T08:45:00.650Z'
taskId: TASK-038
specId: SPEC-009
authorBrain: developer
type: feat
summary: >-
  Construir Command Palette universal (⌘K / Ctrl+K) para acciones, ramas, temas,
  perfiles y repositorios recientes (TASK-038)
files:
  - path: apps/desktop/src/features/palette/CommandPalette.tsx
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/vite.config.ts
    action: modified
---
Construida la Command Palette universal (`CommandPalette.tsx`) sobre `<dialog>` nativo con `closedby="any"` + fallback para WebKit/WKWebView, combobox accesible (`aria-activedescendant`), búsqueda multi-token sin acentos, manejo de `Enter` seguro con IME (`isComposing` / `keyCode 229`), navegación completa por teclado (`↑`/`↓`/`Ctrl+N`/`Ctrl+P`/`Enter`/`Esc`), atajo global `⌘K` / `Ctrl+K` y botón rápido en `App.tsx` indexando dinámicamente acciones, ramas locales/remotas, los 3 temas visuales, perfiles Git y repositorios recientes.
