---
id: CHANGE-029
timestamp: '2026-12-30T16:09:49.109Z'
taskId: TASK-044
specId: SPEC-011
authorBrain: developer
type: feat
summary: >-
  Implementar ProcessLogPort en tiempo real (Git/API/IA), evento Tauri
  process:log y rescate quirúrgico de rama protegida en backend e IPC (TASK-044)
files:
  - path: crates/domain/src/process_log.rs
    action: created
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/domain/src/lib.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/lib.rs
    action: modified
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/activity_log.rs
    action: created
  - path: crates/application/src/slices/branches.rs
    action: modified
  - path: crates/application/src/slices/preferences.rs
    action: modified
  - path: crates/infra-git/src/process_log.rs
    action: created
  - path: crates/infra-git/src/lib.rs
    action: modified
  - path: crates/infra-git/src/command_cli.rs
    action: modified
  - path: crates/infra-git/src/hosting_http.rs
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
  - path: apps/desktop/src/App.tsx
    action: modified
---
Implementación del backend e IPC de **Consola de Procesos en Vivo** y **Rescate de Rama Protegida** (`SPEC-011` / `TASK-044`):

1. **Dominio (`crates/domain`):**
   - `process_log.rs`: `ProcessLogSource` (`Git`, `HostingApi`, `LocalAi`), `ProcessLogStatus` (`Running`, `Success`, `Error`), `ProcessLogEntry`, `ProtectedBranchRescueResult` y detector puro `is_protected_branch_push_error` (`GH013`, `Changes must be made through a pull request`, GitLab/Bitbucket protected branch hooks, distinguiendo bloqueos de secretos).
   - `model.rs`: añadido `#[serde(default)] pub protect_main_branch: bool` en `GitPreferences`.
2. **Aplicación (`crates/application`):**
   - `ports.rs`: `ProcessLogPort` y `GitCommandPort::force_move_branch`.
   - `slices/activity_log.rs`: `ActivityLogSlice` (`list_logs`, `clear_logs`).
   - `slices/branches.rs`: `BranchesSlice::rescue_protected_branch_push` (crea y hace checkout de la nueva rama con los commits locales intactos, restaura la rama protegida local a `origin/<rama>` vía `git branch -f` y hace `push -u`).
3. **Infraestructura e Interfaces (`crates/infra-git`, `apps/desktop`):**
   - `process_log.rs`: `InMemoryProcessLogger` (ring-buffer thread-safe de 300 entradas + listener en tiempo real + `sanitize_logged_text` que enmascara cualquier credencial embebida en URLs).
   - Instrumentación automática de `GitCliCommandAdapter` y `HttpRemoteHostingAdapter` midiendo `duration_ms`, `exit_code`, `stdout` y `stderr`.
   - Wiring en `AppState` y emisión en vivo del evento Tauri `process:log`, comandos IPC (`list_process_logs`, `clear_process_logs`, `rescue_protected_branch_push`), tipos/wrappers en `types.ts`/`ipc.ts` y test de integración real con hook `pre-receive` `GH013`.
