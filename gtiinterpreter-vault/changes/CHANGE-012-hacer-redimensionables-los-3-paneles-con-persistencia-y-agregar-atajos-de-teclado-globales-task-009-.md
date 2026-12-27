---
id: CHANGE-012
timestamp: '2026-12-27T06:14:41.193Z'
taskId: TASK-009
specId: SPEC-003
authorBrain: developer
type: feat
summary: >-
  Hacer redimensionables los 3 paneles con persistencia y agregar atajos de
  teclado globales (TASK-009)
files:
  - path: apps/desktop/src/shared/PaneResizer.tsx
    action: created
  - path: apps/desktop/src/features/sidebar/Sidebar.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se creó `PaneResizer.tsx` accesible (`role="separator"`, `setPointerCapture`, navegación con flechas `←`/`→`/`Home`/`End` y doble clic para restaurar ancho por defecto) y se integró entre Sidebar ↔ Grafo (`180px–420px`) y Grafo ↔ Inspector (`320px–760px`) con persistencia automática en `localStorage` (`gitloom.sidebarWidth`, `gitloom.inspectorWidth`). Además se registraron los atajos de teclado globales en `App.tsx`: `⌘R`/`Ctrl+R` (refrescar repo), `⌘F`/`Ctrl+F` (enfocar filtro de commits), `⌘B`/`Ctrl+B` (nueva rama) y `Escape` para limpiar o desenfocar el buscador. Verificado con `anvil_run_harness` (`pnpm --dir apps/desktop build`, exitCode 0).
