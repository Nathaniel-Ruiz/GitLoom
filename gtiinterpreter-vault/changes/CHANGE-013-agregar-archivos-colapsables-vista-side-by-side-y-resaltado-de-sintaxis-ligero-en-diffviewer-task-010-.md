---
id: CHANGE-013
timestamp: '2026-12-27T06:22:16.921Z'
taskId: TASK-010
specId: SPEC-003
authorBrain: developer
type: feat
summary: >-
  Agregar archivos colapsables, vista Side-by-Side y resaltado de sintaxis
  ligero en DiffViewer (TASK-010)
files:
  - path: apps/desktop/src/features/diff/diffUtils.ts
    action: created
  - path: apps/desktop/src/features/diff/DiffViewer.tsx
    action: modified
---
Se evolucionó `DiffViewer.tsx` junto con el módulo `diffUtils.ts` para ofrecer: (1) archivos colapsables con `<details>`/`<summary>` accesibles (marcador chevron junto a la ruta, botón global `Expand all` / `Collapse all` con `aria-expanded` sincronizado y auto-colapsado inteligente de lockfiles como `Cargo.lock` / `pnpm-lock.yaml` o diffs extensos sin montar sus filas hasta expandir), (2) toggle persistente `Unified` / `Split (Side-by-Side)` con emparejamiento de bloques eliminados/agregados consecutivos (`pairHunkLines`), y (3) resaltado de sintaxis ligero sin dependencias externas para `.rs`, `.ts/.tsx/.js/.jsx`, `.json`, `.toml/.yaml`, `.css` y `.md`. Verificado con `anvil_run_harness` (`pnpm --dir apps/desktop build`, exitCode 0).
