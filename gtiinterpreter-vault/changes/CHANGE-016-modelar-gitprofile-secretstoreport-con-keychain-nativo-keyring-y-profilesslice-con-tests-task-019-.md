---
id: CHANGE-016
timestamp: '2026-12-28T06:20:26.732Z'
taskId: TASK-019
specId: SPEC-005
authorBrain: developer
type: feat
summary: >-
  Modelar GitProfile, SecretStorePort con Keychain nativo (keyring) y
  ProfilesSlice con tests (TASK-019)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/lib.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/profiles.rs
    action: created
  - path: crates/infra-storage/Cargo.toml
    action: modified
  - path: crates/infra-storage/src/lib.rs
    action: modified
  - path: crates/infra-storage/src/json_store.rs
    action: modified
  - path: crates/infra-storage/src/keyring_store.rs
    action: created
  - path: crates/infra-git/tests/integration.rs
    action: modified
---
Se implementó el núcleo de Perfiles Multi-Cuenta (`SPEC-005`): entidades `GitProfile` (con `provider_host` opcional para instancias self-hosted), `GitProvider`, `ProfileAuthMode` (`System`, `SshKey`, `HttpsToken` sin secretos en el modelo) y `GitExecutionAuth` en `crates/domain/src/model.rs`; extensión de `ConfigStorePort` y nuevo `SecretStorePort` en `crates/application/src/ports.rs`; `ProfilesSlice` con validación, asociación por repositorio, resolución de credenciales en tiempo de ejecución y tests unitarios en `crates/application/src/slices/profiles.rs`; persistencia compatible hacia atrás en `JsonConfigStore` (+ test unitario) y bóveda nativa multiplataforma `KeyringSecretStore` (`keyring v3.6.3`: macOS Keychain, Windows Credential Manager y Linux Secret Service) en `crates/infra-storage`. Verificado con `anvil_run_harness` y `cargo check --offline`.
