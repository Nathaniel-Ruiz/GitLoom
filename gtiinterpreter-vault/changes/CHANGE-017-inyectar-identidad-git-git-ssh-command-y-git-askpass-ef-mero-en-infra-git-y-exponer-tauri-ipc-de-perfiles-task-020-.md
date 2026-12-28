---
id: CHANGE-017
timestamp: '2026-12-28T06:29:05.771Z'
taskId: TASK-020
specId: SPEC-005
authorBrain: developer
type: feat
summary: >-
  Inyectar identidad Git, GIT_SSH_COMMAND y GIT_ASKPASS efímero en infra-git y
  exponer Tauri IPC de Perfiles (TASK-020)
files:
  - path: crates/application/src/lib.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/profiles.rs
    action: modified
  - path: crates/infra-git/Cargo.toml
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
---
Se conectó la identidad y autenticación de `GitProfile` al motor CLI de Git y a Tauri IPC: se añadió `AuthResolverPort` e `impl AuthResolverPort for ProfilesSlice` junto con `apply_local_identity` (`git config --local user.name`/`user.email`); en `GitCliCommandAdapter` (`command_cli.rs`) se inyectan `-c user.name=... -c user.email=...` en `commit`/`amend`/`merge`/`cherry-pick`/`stash`, `GIT_SSH_COMMAND` con `-o IdentitiesOnly=yes` para llaves SSH y un guardián RAII `EphemeralAskPass` (directorio `0700` eliminado en `Drop`, sin escribir secretos en el script en disco) para tokens HTTPS; se cableó `KeyringSecretStore` + `ProfilesSlice` en `AppState` (`state.rs`), se expusieron 6 comandos Tauri IPC (`list_profiles`, `save_profile`, `delete_profile`, `has_profile_token`, `get_repo_profile`, `assign_repo_profile`) con sus wrappers en `types.ts`/`ipc.ts`, y se añadió el test de integración `profile_identity_injection_signs_commits_with_assigned_profile`. Verificado con `anvil_run_harness` (`12/12` tests Rust + `pnpm build`).
