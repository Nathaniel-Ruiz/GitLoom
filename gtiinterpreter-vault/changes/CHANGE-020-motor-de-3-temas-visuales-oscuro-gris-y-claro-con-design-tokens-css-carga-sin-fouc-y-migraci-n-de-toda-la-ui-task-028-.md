---
id: CHANGE-020
timestamp: '2026-12-28T06:53:37.535Z'
taskId: TASK-028
specId: SPEC-007
authorBrain: developer
type: feat
summary: >-
  Motor de 3 temas visuales (Oscuro, Gris y Claro) con Design Tokens CSS, carga
  sin FOUC y migración de toda la UI (TASK-028)
files:
  - path: apps/desktop/index.html
    action: modified
  - path: apps/desktop/src/index.css
    action: modified
  - path: apps/desktop/src/shared/theme.ts
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/features/sidebar/Sidebar.tsx
    action: modified
  - path: apps/desktop/src/features/graph/CommitGraphView.tsx
    action: modified
  - path: apps/desktop/src/features/staging/StagingPanel.tsx
    action: modified
  - path: apps/desktop/src/features/diff/DiffViewer.tsx
    action: modified
  - path: apps/desktop/src/shared/ContextMenu.tsx
    action: modified
  - path: apps/desktop/src/shared/PaneResizer.tsx
    action: modified
  - path: apps/desktop/src/features/profiles/ProfilesModal.tsx
    action: modified
  - path: apps/desktop/src/features/profiles/ProfilesManagerSection.tsx
    action: modified
---
Se implementó el motor completo de 3 Temas Visuales (`Oscuro`, `Gris` y `Claro`) con CSS Design Tokens para SPEC-007:\n- `apps/desktop/src/index.css`: tokens semánticos completos para `:root[data-theme="dark"]`, `:root[data-theme="gray"]` (grafito suave `#1c2128` / `#22272e` / `#373e47`) y `:root[data-theme="light"]` (`#ffffff` / `#f3f5f8` / `#d0d7de`, `color-scheme: light`), cubriendo superficies, textos, bordes, acentos, diffs, resaltado de sintaxis, scrollbars y modales `<dialog>`, integrados con `@theme inline` de Tailwind v4.\n- `apps/desktop/index.html` y `apps/desktop/src/shared/theme.ts`: inicialización síncrona sin FOUC (`gitloom.theme`), sincronización con `<meta name="color-scheme">` y hook `useTheme` con soporte multi-ventana (`storage` event).\n- Migración completa de colores fijos a tokens semánticos en `App.tsx` (incluyendo selector rápido de tema en Welcome y barra superior), `Sidebar.tsx`, `CommitGraphView.tsx` (halo SVG y `color-mix(in oklab, ...)`), `StagingPanel.tsx`, `DiffViewer.tsx`, `ContextMenu.tsx`, `PaneResizer.tsx`, `ProfilesModal.tsx` y `ProfilesManagerSection.tsx`.
