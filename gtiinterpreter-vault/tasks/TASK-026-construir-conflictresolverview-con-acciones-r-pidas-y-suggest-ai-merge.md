---
id: TASK-026
title: Construir ConflictResolverView con acciones rápidas y ✨ Suggest AI Merge
specId: SPEC-006
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-024
  - TASK-025
---
Construir el visor interactivo de **Merge Conflicts** con resolución asistida por IA Local:

1. Crear `apps/desktop/src/features/conflicts/ConflictResolverView.tsx` y mostrarlo automáticamente en el Inspector cuando el usuario selecciona un archivo con estado `conflicted`.
2. Para cada `ConflictBlock` del archivo, mostrar lado a lado o apilado `Current (HEAD)` vs `Incoming` con botones de 1 clic: *Accept Current*, *Accept Incoming*, *Accept Both* y **`✨ Suggest AI Merge`**.
3. Al pulsar `✨ Suggest AI Merge`, invocar al modelo local con el bloque y su contexto cercano, mostrar una explicación de 1 línea y el código fusionado propuesto con botones *Apply Suggestion* / *Dismiss*.
4. Cuando queden `0` bloques en conflicto en el archivo, ofrecer botón de 1 clic *Mark Resolved & Stage* (`stageFile`).
