---
id: CHANGE-005
timestamp: '2026-12-21T16:12:59.765Z'
taskId: TASK-004
specId: SPEC-002
authorBrain: developer
type: feat
summary: >-
  Implementar CQRS backend, Tauri IPC y tests de integración para merge,
  cherry-pick y reset (TASK-004)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/branches.rs
    action: modified
  - path: crates/application/src/slices/commits.rs
    action: created
  - path: crates/infra-git/src/command_cli.rs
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
---
Se extendió la arquitectura Hexagonal/CQRS para soportar `merge`, `cherry-pick` y `reset`: se añadió `ResetMode` (`soft`/`mixed`/`hard`) en `crates/domain/src/model.rs`, se amplió `GitCommandPort` en `crates/application/src/ports.rs`, se creó `CommitsSlice` (`cherry_pick`, `reset_to_commit`) y `BranchesSlice::merge_branch`, se implementaron los comandos CLI en `crates/infra-git/src/command_cli.rs`, se registraron los comandos Tauri IPC (`merge_branch`, `cherry_pick`, `reset_to_commit`) y sus wrappers en `types.ts`/`ipc.ts`, y se añadió el test de integración `merge_cherry_pick_and_reset_roundtrip_on_temp_repo` en `crates/infra-git/tests/integration.rs`. Verificado con `anvil_run_harness` (`2/2` tests en `infra-git`), `cargo check --offline` y `pnpm --dir apps/desktop build`.
