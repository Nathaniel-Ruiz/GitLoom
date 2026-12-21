---
id: CHANGE-003
timestamp: '2026-12-20T16:41:08.642Z'
taskId: TASK-003
specId: SPEC-001
authorBrain: developer
type: feat
summary: >-
  Agregar virtual scrolling vertical y scroll horizontal independiente al grafo
  de commits (TASK-003)
files:
  - path: apps/desktop/src/features/graph/CommitGraphView.tsx
    action: modified
---
Se implementó virtual scrolling ligero en `CommitGraphView.tsx` (altura fija `34px`, `OVERSCAN = 12`, medición dinámica con `ResizeObserver` y reset automático al cambiar el filtro manteniendo la fila WIP en la parte superior) y scroll horizontal independiente exclusivo para la columna del grafo cuando `maxLanes` supera `MAX_VISIBLE_GRAPH_WIDTH` (`240px`), con barra horizontal sincronizada y soporte de desplazamiento lateral/Shift+Wheel sin desalinear las columnas de refs ni descripción. Verificado en bucle cerrado mediante `anvil_run_harness` (`pnpm --dir apps/desktop build`, exitCode 0).
