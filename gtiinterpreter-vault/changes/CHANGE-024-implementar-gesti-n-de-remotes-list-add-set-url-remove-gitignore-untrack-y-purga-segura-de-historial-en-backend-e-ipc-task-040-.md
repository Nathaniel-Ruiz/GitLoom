---
id: CHANGE-024
timestamp: '2026-12-29T03:00:43.676Z'
taskId: TASK-040
specId: SPEC-010
authorBrain: developer
type: feat
summary: >-
  Implementar gestión de Remotes (list/add/set-url/remove), .gitignore + Untrack
  y Purga Segura de Historial en backend e IPC (TASK-040)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/repository.rs
    action: modified
  - path: crates/application/src/slices/remotes.rs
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
---
Se implementó en el backend Hexagonal (`domain`, `application`, `infra-git`), Tauri IPC y wrappers TypeScript la gestión de Remotes, `.gitignore` + Untrack y Purga Segura de Historial (`SPEC-010`):\n- `crates/domain/src/model.rs` y `crates/application/src/slices/repository.rs`: entidad `RemoteInfo { name, fetch_url, push_url }` incluida automáticamente en `RepoSnapshot` mediante `Git2QueryAdapter::list_remotes` (ordenando `origin` primero).\n- `crates/application/src/slices/remotes.rs` y `crates/infra-git/src/command_cli.rs`: CRUD de remotes (`add_remote`, `set_remote_url`, `remove_remote`) con validación estricta anti-flags.\n- `crates/application/src/slices/staging.rs` y `crates/infra-git/src/command_cli.rs`:\n  - `ignore_and_untrack`: agrega patrones a `.gitignore` sin duplicados y ejecuta `git rm -r --cached --ignore-unmatch` preservando el archivo local.\n  - `purge_file_from_history`: valida ruta relativa segura dentro del repo, respalda el archivo local en memoria, aísla temporalmente cambios no relacionados con stash automático, ejecuta `git filter-branch` pasando la ruta por variable de entorno (`GITLOOM_PURGE_PATH`, cero riesgo de inyección shell), limpia `refs/original/*`, actualiza `.gitignore` y restaura intacta la copia local en disco.\n- `apps/desktop`: 5 comandos Tauri IPC (`add_remote`, `set_remote_url`, `remove_remote`, `ignore_and_untrack`, `purge_file_from_history`), contratos en `types.ts`/`ipc.ts` y test de integración completo en `crates/infra-git/tests/integration.rs`.
