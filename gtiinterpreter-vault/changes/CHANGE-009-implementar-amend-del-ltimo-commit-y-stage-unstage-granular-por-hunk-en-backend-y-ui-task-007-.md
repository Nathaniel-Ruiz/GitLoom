---
id: CHANGE-009
timestamp: '2026-12-22T15:34:25.555Z'
taskId: TASK-007
specId: SPEC-002
authorBrain: developer
type: feat
summary: >-
  Implementar Amend del último commit y stage/unstage granular por hunk en
  backend y UI (TASK-007)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/staging.rs
    action: modified
  - path: crates/infra-git/src/query_git2.rs
    action: modified
  - path: crates/infra-git/src/command_cli.rs
    action: modified
  - path: crates/infra-git/tests/integration.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src-tauri/src/lib.rs
    action: modified
  - path: apps/desktop/src/shared/types.ts
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: apps/desktop/src/features/staging/StagingPanel.tsx
    action: modified
  - path: apps/desktop/src/features/diff/DiffViewer.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se implementó `Amend` del último commit y stage/unstage granular por hunk: se añadió `raw_patch` exacto generado por `libgit2` en `DiffHunk` (`model.rs`, `query_git2.rs`), se agregaron `commit_amend` y `apply_hunk_patch` (`git commit --amend -m` y `git apply --cached --unidiff-zero [--reverse]` vía stdin) en `ports.rs`, `staging.rs` y `command_cli.rs`, se expusieron los comandos Tauri IPC (`create_commit_amend`, `stage_hunk`, `unstage_hunk`) y wrappers en `types.ts`/`ipc.ts`, se incorporó el checkbox `Amend last commit` en `StagingPanel.tsx` (precargando el mensaje de HEAD) y los botones `Stage hunk` / `Unstage hunk` en cada hunk dentro de `DiffViewer.tsx` con refresco automático en `App.tsx`, más el test de integración `amend_commit_and_hunk_stage_unstage_roundtrip`. Verificado con `anvil_run_harness` (4/4 tests en `infra-git` + `pnpm build`) y `cargo check --offline`.
