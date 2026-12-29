---
id: CHANGE-025
timestamp: '2026-12-29T03:08:10.209Z'
taskId: TASK-041
specId: SPEC-010
authorBrain: developer
type: feat
summary: >-
  Implementar creación automática de repo remoto vía API
  (GitHub/GitLab/Bitbucket) y flujo dual Publish Repository (TASK-041)
files:
  - path: Cargo.toml
    action: modified
  - path: crates/infra-git/Cargo.toml
    action: modified
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/lib.rs
    action: modified
  - path: crates/application/src/slices/profiles.rs
    action: modified
  - path: crates/application/src/slices/remotes.rs
    action: modified
  - path: crates/infra-git/src/hosting_http.rs
    action: created
  - path: crates/infra-git/src/lib.rs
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
Se implementó el flujo dual de publicación remota (`Publish Repository`) y el aprovisionamiento automático vía API (`SPEC-010`):\n- `crates/domain/src/model.rs` y `crates/application/src/ports.rs`: `RemoteTransport` (`Ssh`, `Https`), `CreateRemoteRepoRequest`, `CreatedRemoteRepo`, `GitCommandPort::push_to_remote` y puerto `RemoteHostingPort`.\n- `crates/infra-git/src/hosting_http.rs`: adaptador HTTP/TLS puro en Rust (`HttpRemoteHostingAdapter` con `ureq`) para crear repositorios remotos privados o públicos en **GitHub** (Cloud y Enterprise `/api/v3/user/repos`), **GitLab** (Cloud y Self-Hosted `/api/v4/projects`) y **Bitbucket** (`/2.0/repositories/{workspace}/{slug}`), con 2 tests unitarios (incluyendo servidor HTTP local real).\n- `crates/application/src/slices/remotes.rs` y `profiles.rs`: soporte para conservar/guardar App Token en Keychain también en perfiles `SshKey`, más los dos casos de uso atómicos:\n  1. `publish_to_existing_url`: Caso Cliente (vincula perfil opcional, crea o actualiza `origin` y empuja `HEAD` con `-u` si ya existen commits).\n  2. `create_and_publish_repo`: Caso Personal (toma o guarda el App Token en Keychain, crea el repo vía API, configura `origin` por `SSH` o `HTTPS` y ejecuta `git push --set-upstream origin HEAD`).\n- `apps/desktop`: comandos Tauri IPC (`publish_existing_remote`, `create_and_publish_remote`), wrappers en `types.ts`/`ipc.ts` y test de integración end-to-end en `crates/infra-git/tests/integration.rs`.
