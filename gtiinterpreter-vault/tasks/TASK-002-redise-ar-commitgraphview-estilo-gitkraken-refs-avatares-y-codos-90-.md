---
id: TASK-002
title: 'Rediseñar CommitGraphView estilo GitKraken (refs, avatares y codos 90°)'
specId: SPEC-001
assignedBrain: developer
status: completed
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-001
---
Rediseñar `apps/desktop/src/features/graph/CommitGraphView.tsx` para lograr la estética y legibilidad de GitKraken:

1. **Columna izquierda dedicada de Refs** (ancho fijo ~190px): badges tintados con el color del carril del commit, `✓` en HEAD, íconos diferenciados (local = laptop/branch, remoto = nube, tag = etiqueta) y badge `+N` si hay varias refs en el mismo commit.
2. **Línea horizontal guía** desde el badge de la columna izquierda hasta el centro del nodo en el SVG.
3. **Nodos con iniciales del autor** (ej. `SM`, `AL`, `JR`) dentro de círculos de radio 10px con el color del carril y texto de alto contraste.
4. **Conector vertical superior** usando `row.hasIncoming` y **codos redondeados a 90°** (`Q` SVG path) para `mergeIn` y `toParent`.
5. **Columna derecha de commit** con barrita vertical del color del carril, franja tintada sutil en HEAD/selección, mensaje truncado, timestamp relativo y SHA corto.
