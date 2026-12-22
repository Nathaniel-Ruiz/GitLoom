---
id: CHANGE-006
timestamp: '2026-12-21T17:35:43.964Z'
taskId: TASK-005
specId: SPEC-002
authorBrain: developer
type: feat
summary: >-
  Implementar vertical slice completo de Stash: backend git2/CLI, Tauri IPC,
  Sidebar y modales (TASK-005)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/stash.rs
    action: created
  - path: crates/application/src/slices/repository.rs
    action: modified
  - path: crates/infra-git/src/query_git2.rs
    action: modified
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
  - path: apps/desktop/src/features/sidebar/Sidebar.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se implementó el vertical slice completo de **Stash** de punta a punta: `StashEntry` en `crates/domain/src/model.rs`, `list_stashes` en `GitQueryPort` (`git2::Repository::stash_foreach`) y `stash_save`/`stash_apply`/`stash_pop`/`stash_drop` en `GitCommandPort` (`git stash push/apply/pop/drop`), nuevo slice `crates/application/src/slices/stash.rs` e inclusión de `stashes` en `RepoSnapshot`, comandos Tauri IPC + wrappers en `types.ts`/`ipc.ts`, sección colapsable `Stashes` en `Sidebar.tsx` (Apply/Pop/Drop), botón rápido `Stash` en la barra superior con modales `<dialog>` nativos en `App.tsx`, y test de integración `stash_save_list_apply_pop_and_drop_roundtrip`. Verificado con `anvil_run_harness` (`cargo test --offline && pnpm --dir apps/desktop build`, exitCode 0).
