---
id: TASK-028
title: >-
  Implementar motor de 3 temas visuales (Oscuro, Gris y Claro) con Design Tokens
  CSS
specId: SPEC-007
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies: []
---
Implementar el sistema completo de **3 Temas Visuales (`Oscuro`, `Gris` y `Claro`)** mediante CSS Design Tokens:

1. Definir tokens semánticos en `apps/desktop/src/index.css` para `[data-theme="dark"]` (por defecto), `[data-theme="gray"]` (grafito suave `#1c2128` / `#22272e` / `#373e47`) y `[data-theme="light"]` (`#ffffff` / `#f4f6f9` / `#d0d7de`, `color-scheme: light`), cubriendo superficies, bordes, textos, hovers, scrollbars, modales `<dialog>` y menús contextuales.
2. Migrar los colores hexadecimales fijos de paneles en `App.tsx`, `Sidebar.tsx`, `CommitGraphView.tsx` (incluyendo el halo del nodo SVG y el contraste de badges `color-mix`), `StagingPanel.tsx`, `DiffViewer.tsx`, `ContextMenu.tsx` y `PaneResizer.tsx` a los tokens semánticos para que los 3 temas luzcan nítidos y con contraste accesible.
3. Crear un hook/helper `useTheme` en `apps/desktop/src/shared/theme.ts` que aplique `data-theme` en `document.documentElement` desde el arranque (sin FOUC en `index.html`) y persista la elección.
