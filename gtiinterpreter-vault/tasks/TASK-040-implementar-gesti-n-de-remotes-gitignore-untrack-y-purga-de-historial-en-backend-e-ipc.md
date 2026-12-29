---
id: TASK-040
title: >-
  Implementar gestión de Remotes, .gitignore + Untrack y Purga de Historial en
  backend e IPC
specId: SPEC-010
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-031
---
Implementar en el backend Hexagonal (`domain`, `application`, `infra-git`) y Tauri IPC la gestión de Remotes, `.gitignore` + Untrack y Purga Segura de Historial:

1. Definir `RemoteInfo { name, fetch_url, push_url }` en `crates/domain/src/model.rs` e incluir `remotes: Vec<RemoteInfo>` en `RepoSnapshot` usando `git2` (`list_remotes` en `GitQueryPort`).
2. Extender `GitCommandPort` y `GitCliCommandAdapter` con:
   - `add_remote(repo_path, name, url)`, `set_remote_url(repo_path, name, url)` y `remove_remote(repo_path, name)`.
   - `ignore_and_untrack(repo_path, pattern, target_path)`: agrega `pattern` a `.gitignore` sin duplicados y ejecuta `git rm --cached --ignore-unmatch -- <target_path>` conservando intacto el archivo local en disco.
   - `purge_file_from_history(repo_path, file_path, add_to_gitignore)`: respalda en memoria el archivo local si existe en disco, purga la ruta del historial local (`git filter-branch --force --index-filter "git rm --cached --ignore-unmatch -- <file_path>" --prune-empty -- --all`), limpia `refs/original/`, añade la ruta a `.gitignore` (si se solicita) y restaura el archivo local en disco.
3. Exponer los comandos Tauri IPC y wrappers en `types.ts`/`ipc.ts`, con tests de integración en `crates/infra-git/tests/integration.rs`.
