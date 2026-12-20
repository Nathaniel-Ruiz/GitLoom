---
id: CHANGE-002
timestamp: '2026-12-20T15:32:10.881Z'
taskId: TASK-002
specId: SPEC-001
authorBrain: developer
type: feat
summary: >-
  Rediseñar CommitGraphView estilo GitKraken con columna de refs, hasIncoming,
  avatares y codos 90° (TASK-002)
files:
  - path: apps/desktop/src/features/graph/CommitGraphView.tsx
    action: modified
---
Se rediseñó `CommitGraphView.tsx` al estilo GitKraken: columna izquierda fija de refs (`Branch / Tag`) con badges tintados por color de carril, check en HEAD, íconos diferenciados (local/remoto/tag), badge `+N` y línea guía horizontal hasta el nodo; conector vertical superior continuo usando `row.hasIncoming` (puntas de rama sin línea superior, intermedios conectados arriba y abajo, root sin línea inferior); codos redondeados a 90° (`buildElbowPath`) para `mergeIn` y `toParent`; nodos circulares con iniciales del autor y halo oscuro; barrita vertical de color separando grafo y descripción con franja tintada en HEAD/selección. Verificado con `pnpm --dir apps/desktop build`.
