---
id: TASK-020
title: 'Inyectar identidad Git, SSH y GIT_ASKPASS efímero en infra-git y Tauri IPC'
specId: SPEC-005
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-019
---
Conectar la identidad y credenciales del Perfil activo con el adaptador CLI de Git y Tauri IPC:

1. Extender `GitCliCommandAdapter` (o un contexto `GitExecutionAuth`) en `crates/infra-git/src/command_cli.rs` para:
   - Aplicar `-c user.name=... -c user.email=...` en `commit`/`commit_amend` y proveer `apply_local_identity` (`git config --local user.name` / `user.email`) al vincular un perfil a un repositorio.
   - Configurar `GIT_SSH_COMMAND="ssh -i \"<key_path>\" -o IdentitiesOnly=yes"` en operaciones remotas (`fetch`, `pull`, `push`) cuando el perfil use `SshKey`.
   - Configurar un script efímero `GIT_ASKPASS` en un directorio temporal privado (eliminado en `Drop` al terminar el comando) cuando el perfil use `HttpsToken`.
2. Exponer los comandos Tauri IPC (`list_profiles`, `save_profile`, `delete_profile`, `get_repo_profile`, `assign_repo_profile`) en `commands.rs`, `state.rs`, `lib.rs` y wrappers en `types.ts`/`ipc.ts`.
3. Agregar test de integración en `crates/infra-git/tests/integration.rs` verificando que el commit se firme con el `user.name`/`user.email` del perfil asignado.
