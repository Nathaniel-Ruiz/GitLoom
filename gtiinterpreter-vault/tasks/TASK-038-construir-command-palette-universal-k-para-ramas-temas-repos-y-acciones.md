---
id: TASK-038
title: 'Construir Command Palette universal (⌘K) para ramas, temas, repos y acciones'
specId: SPEC-009
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-028
  - TASK-036
  - TASK-037
---
Construir la **Command Palette (`⌘K` / `Ctrl+K`)** estilo Raycast/Linear en React:

1. Crear `apps/desktop/src/features/palette/CommandPalette.tsx` sobre `<dialog>` nativo activado con `⌘K` / `Ctrl+K` (y botón rápido en la barra superior).
2. Indexar dinámicamente:
   - **Acciones rápidas:** *Refresh*, *Fetch*, *Pull*, *Push*, *New Branch*, *Stash Changes*, *Undo Last Action (Reflog)*, *Open Pull Request Composer*, *Open Repo Insights / Branch Cleanup*, *Open Settings*.
   - **Temas:** *Theme: Dark*, *Theme: Gray*, *Theme: Light*.
   - **Ramas locales y remotas:** saltar/hacer checkout escribiendo el nombre de la rama.
   - **Repositorios recientes:** cambiar de repositorio escribiendo su nombre.
3. Navegación completa con teclado (`↑`, `↓`, `Enter`, `Escape`) con resaltado de la opción seleccionada.
