# Etapa 10 — Publicación Remota (URL Manual / Creación API) e Higiene de Historial (`SPEC-010`)

Documento de cierre técnico, contratos de aprovisionamiento remoto REST, algoritmo de purga segura de historial y auditoría de trazabilidad correspondiente a la **Etapa 10** de **GitLoom**.

---

## 1. Modelo de Dominio y Puertos Hexagonales

### Entidades (`crates/domain/src/model.rs`)
- **`RemoteInfo`:** `{ name, fetch_url, push_url }` incluido en `RepoSnapshot.remotes` mediante `Git2QueryAdapter::list_remotes` (ordenando siempre `origin` en primer lugar).
- **`RemoteTransport`:** `Ssh` (`git@...`) | `Https` (`https://...`).
- **`CreateRemoteRepoRequest`:** `{ profile_id, name, description, private, transport }`.
- **`CreatedRemoteRepo`:** `{ remote_name, web_url, ssh_url, https_url, selected_remote_url, pushed }`.

### Puertos (`crates/application/src/ports.rs`)
- **`GitQueryPort::list_remotes`:** lectura rápida vía `libgit2`.
- **`GitCommandPort`:** `add_remote`, `set_remote_url`, `remove_remote`, `push_to_remote`, `ignore_and_untrack` y `purge_file_from_history`.
- **`RemoteHostingPort::create_repository`:** puerto de salida desacoplado implementado por `HttpRemoteHostingAdapter` (`crates/infra-git/src/hosting_http.rs`) usando `ureq` (cliente HTTP/TLS puro en Rust).

---

## 2. Flujo Dual de Publicación Remota (`RemotesSlice` + `HttpRemoteHostingAdapter`)

1. **Caso Cliente — Conectar URL Existente (`publish_to_existing_url`):**
   - Pensado para repositorios trabajados primero de manera local cuya URL remota es entregada después por el cliente.
   - Si se selecciona un `GitProfile`, lo vincula al repositorio y sincroniza `git config --local user.name/email`.
   - Crea o actualiza el remote (`origin` por defecto) y, si el repositorio ya cuenta con al menos un commit (`head_oid.is_some()`), ejecuta `git push --set-upstream <remote> HEAD` inyectando la llave SSH (`GIT_SSH_COMMAND`) o el token del Keychain (`EphemeralAskPass`). Si el repo es *unborn* (`0` commits), deja el remote listo con `pushed: false`.

2. **Caso Personal — Creación Automática en 1 Clic (`create_and_publish_repo`):**
   - Recupera el App Token / PAT desde `SecretStorePort` (`Keychain`) del perfil seleccionado (permitiendo también guardar el token en Keychain una sola vez para perfiles que usan llave privada `SshKey`).
   - Invoca la API REST oficial del proveedor:
     | Proveedor | Endpoint | Autenticación | Visibilidad |
     | :--- | :--- | :--- | :--- |
     | **GitHub Cloud** | `POST https://api.github.com/user/repos` | `Bearer <token>` | `"private": bool` |
     | **GitHub Enterprise** | `POST https://<host>/api/v3/user/repos` | `Bearer <token>` | `"private": bool` |
     | **GitLab Cloud / Self-Hosted** | `POST https://<host>/api/v4/projects` | `PRIVATE-TOKEN: <token>` | `"visibility": "private" \| "public"` |
     | **Bitbucket Cloud** | `POST https://api.bitbucket.org/2.0/repositories/{workspace}/{slug}` | `Basic base64(user:token)` | `"is_private": bool` |
   - Registra `origin` con la URL `SSH` o `HTTPS` elegida en `RemoteTransport` y ejecuta `git push --set-upstream origin HEAD`.

---

## 3. Higiene `.gitignore` y Purga Segura de Historial (`command_cli.rs`)

### Prevención en Staging (`ignore_and_untrack`)
- `append_gitignore_pattern` verifica línea por línea `.gitignore` para evitar entradas duplicadas y asegura saltos de línea limpios.
- Ejecuta `git rm -r --cached --ignore-unmatch -- <target_path>` para retirar archivos o extensiones (`*.log`, `.env`) del índice de Git **sin tocar jamás el archivo físico en disco**.

### Rescate ante Push Protection (`purge_file_from_history`)
Diseñado para eliminar secretos o archivos subidos accidentalmente en commits previos (p. ej. `.env` bloqueado por *GitHub Push Protection*):
1. **Validación estricta de ruta (`StagingSlice::normalize_relative_repo_path`):** solo acepta segmentos `Component::Normal` relativos al repositorio, rechazando rutas absolutas, `..`, `.git/*` o caracteres de control.
2. **Respaldo en memoria:** si el archivo existe en el árbol de trabajo, lee sus bytes íntegros en memoria antes de tocar Git.
3. **Aislamiento sin pérdida:** normaliza el estado del archivo objetivo respecto a `HEAD` y, si existen otros cambios locales no relacionados, los protege en un stash temporal (`gitloom-temp-pre-purge`).
4. **Reescritura inmune a inyección shell:** ejecuta `git filter-branch --force` pasando la ruta exclusivamente en la variable de entorno `GITLOOM_PURGE_PATH` y usando el filtro constante:
   ```sh
   git rm -rf --cached --ignore-unmatch -- "$GITLOOM_PURGE_PATH"
   ```
5. **Limpieza total y restauración:** elimina todas las referencias residuales bajo `refs/original/*` (para que `git log --all` quede en 0 coincidencias), restaura el stash temporal si se creó, registra la ruta en `.gitignore` y escribe nuevamente los bytes originales del archivo local en disco.

---

## 4. Contratos Tauri IPC y Componentes UI

### Comandos Tauri IPC (`apps/desktop/src-tauri/src/commands.rs`)
| Comando IPC | Entrada | Retorno | Propósito |
| :--- | :--- | :--- | :--- |
| `add_remote` / `set_remote_url` / `remove_remote` | `{ repoPath, name, url? }` | `CommandOutput` | CRUD directo de remotes (`origin`, `upstream`, etc.). |
| `publish_existing_remote` | `{ repoPath, remoteName, remoteUrl, profileId? }` | `CreatedRemoteRepo` | Vincula URL manual de cliente, asigna perfil y hace `push -u`. |
| `create_and_publish_remote` | `{ repoPath, request, apiToken? }` | `CreatedRemoteRepo` | Crea repo vía API (GitHub/GitLab/Bitbucket), configura `origin` y hace `push -u`. |
| `ignore_and_untrack` | `{ repoPath, pattern, targetPath? }` | `CommandOutput` | Añade patrón a `.gitignore` y deja de rastrear en el índice. |
| `purge_file_from_history` | `{ repoPath, filePath, addToGitignore }` | `CommandOutput` | Purga el archivo de todos los commits locales conservando la copia en disco. |

### Componentes React (`apps/desktop/src/features/remotes/`)
- **`PublishRepoModal.tsx`:** modal `<dialog>` de 3 pestañas (*Conectar URL*, *Crear Repo Nuevo API 1-Clic*, *Remotes*), activable desde el botón **`Publish`** de la barra superior (cuando falta `origin`) o desde la sección **Remotes** de `Sidebar.tsx`.
- **`PurgeHistoryModal.tsx`:** modal `<dialog>` de rescate activable desde el menú contextual de cualquier archivo en `StagingPanel.tsx` o desde el botón `Purge history`.

---

## 5. Matriz de Trazabilidad y Auditoría (`SPEC-010`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-040` | `CHANGE-024` | `RemoteInfo`, `list_remotes`, CRUD de remotes, `ignore_and_untrack` y `purge_file_from_history` + test integración | `anvil_run_harness` (`15/15` tests + `pnpm build`) | ✅ |
| `TASK-041` | `CHANGE-025` | `RemoteHostingPort`, `HttpRemoteHostingAdapter` (GitHub/GitLab/Bitbucket) y flujo dual en `RemotesSlice` (+3 tests) | `anvil_run_harness` (`18/18` tests + `pnpm build`) | ✅ |
| `TASK-042` | `CHANGE-026` | `PublishRepoModal.tsx`, `PurgeHistoryModal.tsx`, sección Remotes en `Sidebar` y clic derecho en `StagingPanel` | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-043` | `CHANGE-027` | Documentación técnica `etapa-10-publicacion-e-higiene.md`, actualización de `README.md` y cierre de `SPEC-010` | `anvil_run_harness` (`cargo test && pnpm build`) | ✅ |
