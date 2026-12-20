---
id: TASK-006
title: 'Crear menú contextual en commits y ramas (Checkout, Merge, Cherry-pick)'
specId: SPEC-002
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-002
  - TASK-004
---
Añadir menú contextual accesible (clic derecho) en el grafo de commits y en la lista de ramas del Sidebar:

1. Sobre un **commit**: *Create branch here*, *Cherry-pick commit*, *Reset current branch here (soft/mixed)* y *Copy SHA*.
2. Sobre una **rama local**: *Checkout*, *Merge into current branch* y *Copy branch name*.
3. Cerrar el menú con `Esc` o clic fuera, asegurando navegación limpia y confirmación con `<dialog>` nativo para acciones destructivas (`reset --hard`).
