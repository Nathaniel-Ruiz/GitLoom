---
id: CHANGE-034
timestamp: '2026-12-30T21:48:36.986Z'
taskId: TASK-026
specId: SPEC-006
authorBrain: developer
type: feat
summary: >-
  Construir ConflictResolverView interactivo con acciones 1-clic, ✨ Suggest AI
  Merge editable y Mark Resolved & Stage en el Inspector (TASK-026)
files:
  - path: apps/desktop/src/features/conflicts/ConflictResolverView.tsx
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/index.css
    action: modified
---
Construcción e integración del visor interactivo de **Merge Conflicts** con asistencia de IA Local (`SPEC-006` / `TASK-026`):

1. **`ConflictResolverView.tsx` (`apps/desktop/src/features/conflicts/`) e `index.css`:**
   - Cuadrícula adaptable por CSS Container Query (`.conflict-pane-container` / `@container (min-width: 520px)`) que muestra `Current (HEAD)` vs `Incoming` apilados cuando el Inspector es angosto y lado a lado al ensancharlo, con resaltado de sintaxis reutilizando `tokenizeCodeLine`.
   - Acciones en 1 clic por cada `ConflictBlock`: *Accept Current*, *Accept Incoming*, *Accept Both* y **`✨ Suggest AI Merge`**.
   - Panel de propuesta de IA Local mostrando la explicación en 1 línea y un `<textarea>` monoespaciado editable con el código fusionado antes de confirmar (*Apply Suggestion* / *Dismiss*), además de `<details>` opcional para inspeccionar el contexto adyacente y `diff3`.
   - Estado de `0` conflictos restantes con botón prominente **`Mark Resolved & Stage`** y opción para alternar entre `ConflictResolverView` y `DiffViewer`.
2. **Integración en `App.tsx`:**
   - Apertura automática de `ConflictResolverView` al seleccionar cualquier archivo unstaged con estado `conflicted`, recarga automática mediante `onRepoChanged` (File Watcher) y conexión directa con `AiSetupModal` cuando el modelo local aún no se ha descargado.
