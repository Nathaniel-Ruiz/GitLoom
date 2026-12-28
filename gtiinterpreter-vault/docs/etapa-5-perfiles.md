# Etapa 5 — Perfiles Multi-Cuenta: Identidad Local, Proveedor, SSH y Keychain (`SPEC-005`)

Documento de cierre técnico, modelo de seguridad, contratos IPC y auditoría de trazabilidad correspondiente a la **Etapa 5** de **GitLoom**.

---

## 1. Modelo de Dominio Puro (`crates/domain/src/model.rs`)

La capa de dominio define las entidades de identidad multi-cuenta con `#[serde(rename_all = "camelCase")]`, sin ninguna dependencia de sistema de archivos, `git2` ni librerías de llavero:

- **`GitProvider`:** `GitHub` | `GitLab` | `Bitbucket` | `Custom`.
- **`ProfileAuthMode`** (`#[serde(tag = "kind", rename_all = "camelCase")]`):
  - `System`: delega credenciales remotas al agente/helper global del sistema e inyecta únicamente `user.name` / `user.email`.
  - `SshKey { key_path: String }`: ruta a la llave privada dedicada del perfil.
  - `HttpsToken { username: String }`: almacena únicamente el usuario HTTP en configuración; el token real jamás viaja dentro de `GitProfile`.
- **`GitProfile`:** `{ id, name, color, provider, provider_host, git_name, git_email, auth_mode }`.
- **`GitExecutionAuth`:** estructura efímera en memoria resuelta justo antes de invocar un comando `git` (`git_name`, `git_email`, `ssh_key_path`, `https_credentials`).

---

## 2. Arquitectura Hexagonal de Almacenamiento y Secretos

### Puertos (`crates/application/src/ports.rs`)
- **`ConfigStorePort`:** extendido con `list_profiles`, `save_profile`, `delete_profile`, `get_repo_profile` y `set_repo_profile`.
- **`SecretStorePort`:** `set_token`, `get_token` y `delete_token`.
- **`AuthResolverPort`:** `resolve_auth(&Path) -> DomainResult<Option<GitExecutionAuth>>`, implementado por `ProfilesSlice` (`crates/application/src/slices/profiles.rs`) para desacoplar `infra-git` del almacenamiento.

### Adaptadores (`crates/infra-storage`)
- **`JsonConfigStore` (`json_store.rs`):** persiste `profiles: Vec<GitProfile>` y el mapa `repo_profiles: HashMap<String, String>` (con rutas normalizadas) en `config.json` sin escribir jamás un token o contraseña. Al eliminar un perfil, limpia automáticamente todas las vinculaciones de repositorios asociadas.
- **`KeyringSecretStore` (`keyring_store.rs`):** utiliza `keyring v3.6.3` bajo el servicio `com.personal.gitloom.profiles` para guardar, consultar y revocar Personal Access Tokens / App Tokens directamente en:
  - **macOS:** Keychain Access
  - **Windows:** Credential Manager
  - **Linux:** Secret Service / Kernel Keyutils

---

## 3. Inyección Segura en `GitCliCommandAdapter` (`crates/infra-git/src/command_cli.rs`)

1. **Identidad de Autor por Operación (`run_git_with_identity` & `apply_local_identity`):**
   - Al vincular un perfil a un repositorio (`assign_repo_profile_and_sync`), GitLoom sincroniza `git config --local user.name` y `git config --local user.email`.
   - Además, toda operación que crea commits (`commit`, `commit_amend`, `merge_branch`, `cherry_pick`, `stash_save`) antepone `-c user.name=<git_name> -c user.email=<git_email>` garantizando que ningún commit se firme con el correo equivocado.
2. **Aislamiento de Llaves SSH (`GIT_SSH_COMMAND`):**
   - Si el perfil usa `ProfileAuthMode::SshKey`, `fetch`/`pull`/`push` exportan en el subproceso:
     ```text
     GIT_SSH_COMMAND=ssh -i "<key_path>" -o IdentitiesOnly=yes
     ```
     evitando colisiones de `Too many authentication failures` cuando `ssh-agent` tiene múltiples llaves cargadas.
3. **Helper `GIT_ASKPASS` Efímero con Cero Secretos en Disco (`EphemeralAskPass`):**
   - Si el perfil usa `ProfileAuthMode::HttpsToken`, `EphemeralAskPass::create()` crea un directorio temporal exclusivo (`0o700` en Unix) con un script mínimo (`askpass.sh` en Unix / `askpass.cmd` en Windows).
   - **El script en disco no contiene credenciales:** únicamente lee `GITLOOM_ASKPASS_USER` y `GITLOOM_ASKPASS_TOKEN` desde el entorno privado del proceso hijo `git`.
   - Al terminar `fetch`/`pull`/`push` (incluso ante error o pánico), `Drop for EphemeralAskPass` elimina el directorio temporal de inmediato.

---

## 4. Contratos Tauri IPC y Componentes Frontend

### Comandos Tauri (`apps/desktop/src-tauri/src/commands.rs`)
| Comando IPC | Entrada | Retorno | Propósito |
| :--- | :--- | :--- | :--- |
| `list_profiles` | — | `GitProfile[]` | Lista todos los perfiles configurados. |
| `save_profile` | `{ profile, token? }` | `GitProfile[]` | Crea/edita un perfil y guarda/rota el token en el Keychain si se provee. |
| `delete_profile` | `{ profileId }` | `GitProfile[]` | Elimina el perfil, borra su token del Keychain y desvincula repos. |
| `has_profile_token` | `{ profileId }` | `boolean` | Verifica si existe un token guardado en el Keychain sin exponerlo al WebView. |
| `get_repo_profile` | `{ repoPath }` | `GitProfile \| null` | Obtiene el perfil activo asignado al repositorio abierto. |
| `assign_repo_profile` | `{ repoPath, profileId }` | `GitProfile \| null` | Vincula/desvincula un perfil al repo y sincroniza `git config --local`. |

### Interfaz React (`apps/desktop/src/features/profiles/`)
- **`ProfilesManagerSection.tsx`:** panel reutilizable de administración CRUD de perfiles (preparado también para incrustarse en la pestaña *Proveedores Git & Perfiles* de `SettingsModal` en `SPEC-007`), con swatches de color, radios de proveedor y modo de auth, selector nativo de archivo SSH (`gitApi.pickSshKeyFile`) e indicador `Saved in OS Keychain ✓`.
- **`ProfilesModal.tsx`:** modal nativo `<dialog>` sobre top-layer accesible (`aria-labelledby`, `showModal()`).
- **Selector Rápido en `App.tsx`:** badge en la barra superior junto a la rama activa para cambiar de perfil o volver a `Default Identity` en 1 clic, más acceso directo desde la pantalla de bienvenida.

---

## 5. Matriz de Trazabilidad y Auditoría (`SPEC-005`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-019` | `CHANGE-016` | `GitProfile`, `SecretStorePort`, `KeyringSecretStore`, `JsonConfigStore` y `ProfilesSlice` (+3 tests) | `anvil_run_harness` (`cargo test`) | ✅ |
| `TASK-020` | `CHANGE-017` | `AuthResolverPort`, `-c user.name/email`, `GIT_SSH_COMMAND`, `EphemeralAskPass`, 6 comandos IPC + test de integración | `anvil_run_harness` (`12/12` tests + `pnpm build`) | ✅ |
| `TASK-021` | `CHANGE-018` | `ProfilesManagerSection.tsx`, `ProfilesModal.tsx` (`<dialog>`) y selector rápido por repo en `App.tsx` | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-022` | `CHANGE-019` | Documentación técnica `etapa-5-perfiles.md`, actualización de `README.md` y cierre de `SPEC-005` | `anvil_run_harness` (`cargo test && pnpm build`) | ✅ |
