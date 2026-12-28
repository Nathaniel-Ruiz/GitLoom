---
id: TASK-019
title: 'Modelar GitProfile, SecretStorePort (Keychain) y ProfilesSlice'
specId: SPEC-005
assignedBrain: developer
status: pending
testCommand: cargo test --offline -p domain -p application -p infra-storage
dependencies: []
---
Implementar el núcleo de dominio, puertos y almacenamiento seguro para **Perfiles Multi-Cuenta (`SPEC-005`)**:

1. Definir `GitProfile` (incluyendo `provider_host: Option<String>` para hosts oficiales o instancias self-hosted como GitLab empresarial), `GitProvider` (`GitHub`, `GitLab`, `Bitbucket`, `Custom`), `ProfileAuthMode` (`System`, `SshKey { key_path }`, `HttpsToken { username }`) y `GitExecutionAuth` en `crates/domain/src/model.rs`.
2. Extender `ConfigStorePort` (`list_profiles`, `save_profile`, `delete_profile`, `get_repo_profile`, `set_repo_profile`) y crear `SecretStorePort` (`set_token`, `get_token`, `delete_token`) en `crates/application/src/ports.rs`.
3. Implementar la persistencia de perfiles (sin tokens en texto plano) en `crates/infra-storage/src/json_store.rs` y `KeyringSecretStore` con el crate `keyring` en `crates/infra-storage/src/keyring_store.rs`.
4. Crear `ProfilesSlice` en `crates/application/src/slices/profiles.rs` con tests unitarios.
