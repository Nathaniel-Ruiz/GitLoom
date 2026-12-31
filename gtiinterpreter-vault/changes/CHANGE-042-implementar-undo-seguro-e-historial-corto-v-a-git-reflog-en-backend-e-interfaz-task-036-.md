---
id: CHANGE-042
timestamp: '2026-12-31T08:29:47.819Z'
taskId: TASK-036
specId: SPEC-009
authorBrain: developer
type: feat
summary: >-
  Implementar Undo seguro e historial corto vía Git Reflog en backend e interfaz
  (TASK-036)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/commits.rs
    action: modified
  - path: crates/infra-git/src/query_git2.rs
    action: modified
  - path: crates/infra-git/tests/integration.rs
    action: modified
  - path: apps/desktop/src-tauri/src/state.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src-tauri/src/lib.rs
    action: modified
  - path: apps/desktop/src/shared/types.ts
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: apps/desktop/src/features/undo/ReflogUndoModal.tsx
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/vite.config.ts
    action: modified
---
Implementado Undo seguro basado en Git Reflog de punta a punta: `ReflogEntry` y `parse_reflog_action_and_message` en `domain`, `GitQueryPort::list_reflog` vía `git2::Repository::reflog("HEAD")`, `CommitsSlice::list_reflog`, comando Tauri IPC `get_reflog`, `ReflogUndoModal.tsx` accesible desde el botón `Undo` de la barra superior (con deshacer en 1 clic a `HEAD@{1}`, modos Soft/Mixed/Hard, confirmación automática ante cambios sin guardar y línea de tiempo completa del Reflog), test de integración `reflog_list_and_safe_undo_roundtrip` y separación de vendor chunks en `vite.config.ts`.
