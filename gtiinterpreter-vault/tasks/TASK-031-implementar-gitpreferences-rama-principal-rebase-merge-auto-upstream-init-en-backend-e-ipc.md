---
id: TASK-031
title: >-
  Implementar GitPreferences (rama principal, rebase/merge, auto-upstream, init)
  en backend e IPC
specId: SPEC-007
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies: []
---
Implementar `GitPreferences` de punta a punta en el backend Hexagonal y Tauri IPC:

1. Definir en `crates/domain/src/model.rs`:
   - `PullStrategy` (`Merge`, `Rebase`, `FastForwardOnly`), `MergeStrategy` (`Default`, `NoFastForward`, `Squash`) y `GitPreferences` (`default_branch_name`, `pull_strategy`, `merge_strategy`, `auto_prune_on_fetch`, `auto_set_upstream_on_push`, `auto_stash`) con `Default` sensato (`"main"`, `Merge`, `Default`, `true`, `true`, `true`).
2. Extender `ConfigStorePort` y `JsonConfigStore` (`load_preferences`, `save_preferences`) con compatibilidad hacia atrás (`#[serde(default)]`).
3. Aplicar `GitPreferences` realmente en `GitCommandPort`, slices (`repository`/`branches`/`remotes`) y `GitCliCommandAdapter`:
   - `init_repository(path, default_branch)` (`git init -b <default_branch>`).
   - `rebase_branch(repo_path, onto_branch, auto_stash)` (`git rebase [--autostash] <onto>`).
   - `merge_branch` respetando `MergeStrategy` (`--no-ff` / `--squash`) y `pull` respetando `PullStrategy` (`--no-rebase` / `--rebase` / `--ff-only` + `--autostash`).
   - `fetch` respetando `auto_prune_on_fetch` y `push` usando `git push -u origin HEAD` automáticamente cuando la rama actual aún no tenga upstream y `auto_set_upstream_on_push` sea `true`.
4. Exponer comandos Tauri IPC (`get_git_preferences`, `save_git_preferences`, `init_repository`, `rebase_branch`), wrappers en `types.ts`/`ipc.ts` y test de integración en `crates/infra-git/tests/integration.rs`.
