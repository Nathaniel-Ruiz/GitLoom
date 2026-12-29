---
id: TASK-041
title: >-
  Implementar creación automática de repo remoto vía API
  (GitHub/GitLab/Bitbucket) y flujo Publish Repository
specId: SPEC-010
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-040
---
Implementar el aprovisionamiento automático de repositorios remotos vía API y el flujo unificado de publicación (`publish_repository`):

1. Definir en `crates/domain` y `crates/application`:
   - `RemoteTransport` (`Ssh`, `Https`), `CreateRemoteRepoRequest` (`profile_id`, `name`, `description`, `private`, `transport`) y `CreatedRemoteRepo` (`web_url`, `ssh_url`, `https_url`, `selected_remote_url`).
   - Puerto `RemoteHostingPort` para crear repositorios remotos usando el App Token almacenado en `SecretStorePort` (`Keychain`) del `GitProfile` seleccionado:
     - **GitHub** (`POST https://api.github.com/user/repos` o `https://<host>/api/v3/user/repos`).
     - **GitLab / Self-Hosted** (`POST https://<host>/api/v4/projects` con `visibility: private | public`).
     - **Bitbucket** (`POST https://api.bitbucket.org/2.0/repositories/<username>/<slug>`).
2. Implementar en `RemotesSlice`:
   - `publish_to_existing_url(repo_path, remote_name, remote_url)` (Caso Cliente: registra o actualiza `origin` y ejecuta `git push -u <remote_name> HEAD` con la autenticación SSH/HTTPS del perfil asignado).
   - `create_and_publish_repo(repo_path, request)` (Caso Personal: vincula el perfil al repo si aún no estaba vinculado, crea el repo vía API, configura `origin` con la URL `SSH` o `HTTPS` elegida y ejecuta `git push -u origin HEAD`).
3. Exponer comandos Tauri IPC (`publish_existing_remote`, `create_and_publish_remote`) y wrappers en `ipc.ts` + tests unitarios del cliente/mapeo de payloads.
