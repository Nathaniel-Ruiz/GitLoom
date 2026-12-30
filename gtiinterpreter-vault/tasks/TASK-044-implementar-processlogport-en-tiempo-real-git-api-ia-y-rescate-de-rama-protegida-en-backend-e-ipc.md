---
id: TASK-044
title: >-
  Implementar ProcessLogPort en tiempo real (Git/API/IA) y rescate de rama
  protegida en backend e IPC
specId: SPEC-011
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies: []
---
Implementar el backend de **Consola de Procesos en Vivo** y **Rescate de Rama Protegida** (`SPEC-011`):

1. En `crates/domain`, definir `ProcessLogSource` (`Git`, `HostingApi`, `LocalAi`), `ProcessLogStatus` (`Running`, `Success`, `Error`), `ProcessLogEntry`, `ProtectedBranchRescueResult` y añadir `#[serde(default)] pub protect_main_branch: bool` en `GitPreferences`.
2. En `crates/application`, definir `ProcessLogPort`, `ActivityLogSlice`, añadir `force_move_branch(repo_path, branch_name, target_ref)` en `GitCommandPort`, e implementar `rescue_protected_branch_push` en `BranchesSlice` (crea y hace checkout de la nueva rama con los commits actuales, restaura la rama protegida local a `origin/<rama>` si existe, y opcionalmente ejecuta `push`).
3. En `crates/infra-git` y `apps/desktop/src-tauri`, instrumentar `GitCliCommandAdapter` y `HttpRemoteHostingAdapter` con `ProcessLogPort` (sanitizando cualquier secreto, midiendo `duration_ms` y emitiendo eventos Tauri `process:log` en tiempo real + ring-buffer de hasta 300 entradas) y exponer comandos Tauri IPC (`list_process_logs`, `clear_process_logs`, `rescue_protected_branch_push`) + `types.ts`/`ipc.ts` y tests de integración.
