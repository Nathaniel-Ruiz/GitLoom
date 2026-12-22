---
id: CHANGE-007
timestamp: '2026-12-22T15:11:12.657Z'
taskId: TASK-006
specId: SPEC-002
authorBrain: developer
type: feat
summary: >-
  Crear menú contextual en commits y ramas para Checkout, Crear rama aquí,
  Merge, Cherry-pick y Reset (TASK-006)
files:
  - path: apps/desktop/src/shared/ContextMenu.tsx
    action: created
  - path: apps/desktop/src/features/graph/CommitGraphView.tsx
    action: modified
  - path: apps/desktop/src/features/sidebar/Sidebar.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/branches.rs
    action: modified
  - path: crates/infra-git/src/command_cli.rs
    action: modified
  - path: crates/infra-git/tests/integration.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
---
Se implementó el menú contextual accesible (`ContextMenu.tsx`) basado en la Popover API nativa (`popover="auto"`, cierre con `Esc`/clic fuera, navegación con flechas y ajuste automático dentro del viewport) y se integró en `CommitGraphView.tsx` (clic derecho sobre commits: *Create branch here*, *Cherry-pick commit*, *Reset Soft/Mixed/Hard* con confirmación en `<dialog>` nativo, y *Copy SHA*) y en `Sidebar.tsx` (clic derecho sobre ramas locales: *Checkout*, *Merge into current branch* y *Copy branch name*). Además se extendió `create_branch` con `start_point` opcional en toda la cadena Hexagonal/Tauri para crear ramas desde cualquier commit histórico. Verificado con `anvil_run_harness` y `cargo test --offline`.
