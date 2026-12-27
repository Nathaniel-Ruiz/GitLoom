---
id: CHANGE-011
timestamp: '2026-12-27T05:40:26.422Z'
taskId: TASK-008
specId: SPEC-003
authorBrain: developer
type: feat
summary: >-
  Implementar File Watcher Event-Driven con notify y auto-refresco por evento
  Tauri repo:changed (TASK-008)
files:
  - path: apps/desktop/src-tauri/Cargo.toml
    action: modified
  - path: apps/desktop/src-tauri/src/watcher.rs
    action: created
  - path: apps/desktop/src-tauri/src/state.rs
    action: modified
  - path: apps/desktop/src-tauri/src/lib.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se implementó observación automática Event-Driven con `notify` (`v8.2.2`): `RepoWatcherManager` en `apps/desktop/src-tauri/src/watcher.rs` con debounce de 300ms, liberación limpia al cambiar de repositorio, filtro de eventos de solo lectura (`EventKind::Access`) y rutas ruidosas (`.git/objects`, `.git/logs`, `.git/*.lock`, `node_modules`, `target`) + test unitario; activación automática al ejecutar `open_repository` y suscripción con `listen("repo:changed", ...)` en `ipc.ts` y `App.tsx` para refrescar el snapshot y el diff del archivo activo en segundo plano sin bloquear la UI. Verificado con `anvil_run_harness` y `cargo test -p gitloom-desktop`.
