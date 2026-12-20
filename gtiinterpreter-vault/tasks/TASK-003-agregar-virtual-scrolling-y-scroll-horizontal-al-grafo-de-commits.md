---
id: TASK-003
title: Agregar virtual scrolling y scroll horizontal al grafo de commits
specId: SPEC-001
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-002
---
Optimizar el renderizado de `CommitGraphView.tsx` para repositorios grandes:

1. Implementar **virtual scrolling** ligero (sin dependencias pesadas) basado en altura fija de fila (`34px`), `scrollTop`, altura del viewport y un overscan de ~12 filas arriba/abajo.
2. Permitir **scroll horizontal independiente** solo en el área del grafo cuando `maxLanes` exceda el ancho visible, manteniendo alineadas la columna izquierda de refs y la derecha de descripción.
3. Verificar que filtrar commits y seleccionar la fila WIP sigan funcionando de forma exacta con el viewport virtualizado.
