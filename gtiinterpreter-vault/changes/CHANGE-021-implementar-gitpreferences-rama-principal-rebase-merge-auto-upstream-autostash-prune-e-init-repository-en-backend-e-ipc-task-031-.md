---
id: CHANGE-021
timestamp: '2026-12-29T02:38:26.892Z'
taskId: TASK-031
specId: SPEC-007
authorBrain: developer
type: feat
summary: >-
  Implementar GitPreferences (rama principal, rebase/merge, auto-upstream,
  autostash, prune e init_repository) en backend e IPC (TASK-031)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/preferences.rs
    action: created
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/repository.rs
    action: modified
  - path: crates/application/src/slices/branches.rs
    action: modified
  - path: crates/application/src/slices/remotes.rs
    action: modified
  - path: crates/infra-storage/src/json_store.rs
    action: modified
  - path: crates/infra-git/src/command_cli.rs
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
---
Se implementó `GitPreferences` de punta a punta en el backend Hexagonal, Tauri IPC y wrappers TypeScript (`SPEC-007`):\n- `crates/domain/src/model.rs`: `PullStrategy` (`Merge`, `Rebase`, `FastForwardOnly`), `MergeStrategy` (`Default`, `NoFastForward`, `Squash`) y `GitPreferences` con defaults seguros (`default_branch_name = "main"`, `auto_prune_on_fetch = true`, `auto_set_upstream_on_push = true`, `auto_stash = true`).\n- `crates/application`: `PreferencesSlice` (+ test unitario), `RepositorySlice::init_and_open`, `BranchesSlice::with_config` (`merge_branch` con `MergeStrategy` + `rebase_branch` con `auto_stash`), `RemotesSlice::with_config` (`fetch` con `--prune`, `pull` con estrategia + `--autostash`, `push` con `--set-upstream` automático) y extensión de `ConfigStorePort`.\n- `crates/infra-storage/src/json_store.rs`: persistencia retrocompatible (`#[serde(default)]`) de `preferences`.\n- `crates/infra-git`: `init_repository` (`git init -b`), `rebase_branch`, `merge_branch` con estrategias, `push` con detección de upstream (`@{u}`), soporte de ramas unborn recién inicializadas en `query_git2.rs` y test de integración completo en `tests/integration.rs`.\n- `apps/desktop`: comandos Tauri IPC (`get_git_preferences`, `save_git_preferences`, `init_repository`, `rebase_branch`) y wrappers en `types.ts`/`ipc.ts`.
