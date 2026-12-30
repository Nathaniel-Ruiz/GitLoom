# Etapa 11 — Consola de Procesos en Vivo (`>_ Activity Log`) y Rescate de Rama Protegida (`SPEC-011`)

Documento de cierre técnico, contratos de telemetría local sanitizada, algoritmo quirúrgico de rescate ante reglas de rama protegida (`GH013` / Pull Request requerido) y auditoría de trazabilidad correspondiente a la **Etapa 11** de **GitLoom**.

---

## 1. Modelo de Dominio y Puertos Hexagonales

### Entidades (`crates/domain/src/process_log.rs` y `model.rs`)
- **`ProcessLogSource`:** `Git` | `HostingApi` | `LocalAi`.
- **`ProcessLogStatus`:** `Running` | `Success` | `Error`.
- **`ProcessLogEntry`:** `{ id, timestamp_ms, source, title, command, repo_path, status, duration_ms, exit_code, stdout, stderr }`.
- **`ProtectedBranchRescueResult`:** `{ new_branch, protected_branch, reset_to_ref, pushed }`.
- **`is_protected_branch_push_error(raw: &str) -> bool`:** clasificador puro que identifica rechazos remotos por protección de rama (`GH013` + `Repository rule violations`, `Changes must be made through a pull request`, `protected branch hook declined`, `not allowed to push code to protected branches`) excluyendo explícitamente violaciones de escaneo de secretos (`Push cannot contain secrets`).
- **`GitPreferences.protect_main_branch`:** bandera booleana opcional (`false` por defecto) persistida en `config.json` para habilitar advertencia y desvío en 1 clic antes de hacer commit directo sobre `main`, `master` o `defaultBranchName`.

### Puertos y Slices (`crates/application/`)
- **`ProcessLogPort` (`ports.rs`):** `record_start`, `record_finish`, `list_entries`, `clear_entries`.
- **`GitCommandPort::force_move_branch` (`ports.rs`):** reposiciona una referencia local existente (`git branch -f <branch> <target_ref>`).
- **`ActivityLogSlice` (`slices/activity_log.rs`):** fachada de consulta y limpieza del historial de procesos filtrable por repositorio activo (conservando siempre entradas globales con `repo_path: None`).
- **`BranchesSlice::rescue_protected_branch_push` (`slices/branches.rs`):** caso de uso atómico de rescate ante ramas protegidas.

---

## 2. Arquitectura de Telemetría en Tiempo Real y Sanitización (`InMemoryProcessLogger`)

Implementado en `crates/infra-git/src/process_log.rs` e inyectado desde el Composition Root (`apps/desktop/src-tauri/src/state.rs` y `lib.rs`):

```mermaid
sequenceDiagram
    participant UI as React UI (ActivityLogDrawer)
    participant Tauri as Tauri Event Bus
    participant Logger as InMemoryProcessLogger (300 ring-buffer)
    participant Adapter as GitCliCommandAdapter / HttpRemoteHostingAdapter

    Adapter->>Logger: record_start(Git, "git push", "git push --set-upstream origin HEAD", repo)
    Logger->>Logger: sanitize_logged_text() + push_front(Running)
    Logger-->>Tauri: emit("process:log", entry { status: "running" })
    Tauri-->>UI: Spinner en vivo (⏳ git push...)
    Adapter->>Adapter: Ejecuta subproceso / HTTP midiendo Instant::now()
    Adapter->>Logger: record_finish(id, Error/Success, duration_ms, exit_code, stdout, stderr)
    Logger->>Logger: sanitize_logged_text(stdout/stderr)
    Logger-->>Tauri: emit("process:log", entry { status, durationMs, stdout, stderr })
    Tauri-->>UI: Actualiza fila en vivo (auto-expande stderr si status == "error")
```

### Garantías de Seguridad y Ruido Cero
1. **Cero exposición de secretos:** las credenciales HTTPS viajan únicamente por variables de entorno efímeras (`GITLOOM_ASKPASS_TOKEN`) y cabeceras HTTP nunca enviadas al logger. Adicionalmente, `sanitize_logged_text` redacta cualquier credencial embebida en URLs (`https://user:token@host` → `https://user:***@host`) tanto en comandos como en `stdout`/`stderr`.
2. **Filtro de sondas internas (`is_internal_probe`):** comandos internos de inspección silenciosa (`show-ref --verify --quiet`, `rev-parse @{u}`, `status --porcelain`, `for-each-ref`) se excluyen para que la consola muestre exclusivamente operaciones reales del usuario.

---

## 3. Rescate Quirúrgico de Rama Protegida (`GH013` / PR Requerido)

Cuando un desarrollador hace commit accidentalmente sobre `master` o `main` y el servidor remoto rechaza el `git push` exigiendo Pull Request:

1. **Detección Reactiva (`App.tsx` + `ProtectedBranchRescueModal.tsx`):**
   - `handlePushWithRescue` intercepta el error del comando `git_push`; si `isProtectedBranchPushError(msg)` es verdadero, abre automáticamente `ProtectedBranchRescueModal` pre-llenando un nombre de rama limpio derivado del último commit (`suggestBranchNameFromMessage`, ej. `feat(ai): define catalog` → `feat/define-catalog`).
2. **Ejecución en 1 Clic (`BranchesSlice::rescue_protected_branch_push`):**
   - **Paso 1:** Ejecuta `git switch -c <nueva-rama>`, moviendo `HEAD` a la nueva rama con todos los commits locales intactos.
   - **Paso 2:** Descubre el upstream de la rama protegida (`origin/master` u `origin/<rama>`) vía `GitQueryPort::list_branches` y ejecuta `git branch -f <rama-protegida> <upstream>`, dejando la rama protegida local en `ahead = 0, behind = 0`.
   - **Paso 3:** Ejecuta `git push --set-upstream origin <nueva-rama>` para dejar la rama publicada y lista para abrir el Pull Request.
3. **Prevención Local (`protectMainBranch`):**
   - Si el usuario activa **Proteger rama principal localmente** en `Configuración → Git & Flujo`, cualquier intento de commit nuevo sobre `main`/`master` abre un diálogo preventivo que permite **Crear rama y hacer Commit** en un solo paso antes siquiera de tocar la rama protegida.

---

## 4. Contratos Tauri IPC y Componentes UI

### Comandos y Eventos Tauri (`apps/desktop/src-tauri/src/commands.rs` y `lib.rs`)
| Contrato | Tipo | Payload / Parámetros | Retorno | Propósito |
| :--- | :---: | :--- | :--- | :--- |
| `process:log` | Evento | `ProcessLogEntry` | Push en vivo | Notifica transiciones `running` y `success`/`error` en tiempo real. |
| `list_process_logs` | Query | `{ repoPath?: string \| null }` | `ProcessLogEntry[]` | Hidrata el historial reciente al abrir o cambiar de repositorio. |
| `clear_process_logs` | Command | `{}` | `void` | Vacía el ring-buffer en memoria de la sesión actual. |
| `rescue_protected_branch_push` | Command | `{ repoPath, protectedBranch, newBranch, pushNewBranch }` | `ProtectedBranchRescueResult` | Ejecuta la cirugía completa de rescate y `push -u` en 1 clic. |

### Componentes React (`apps/desktop/src/features/`)
- **`logs/ActivityLogDrawer.tsx`:** barra inferior permanente + consola redimensionable (`135px`–`500px`, atajo global **`⌘J` / `Ctrl+J`** y botón **`Logs`** en toolbar), filtros (`Todos`, `Git`, `API`, `IA Local`, `Errores`), filas `<details>`/`<summary>` auto-expandibles en errores y copiado al portapapeles.
- **`branches/ProtectedBranchRescueModal.tsx`:** asistente modal `<dialog>` de rescate en 1 clic + generador de slugs `suggestBranchNameFromMessage`.

---

## 5. Matriz de Trazabilidad y Auditoría (`SPEC-011`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-044` | `CHANGE-029` | `ProcessLogEntry`, `ProcessLogPort`, `InMemoryProcessLogger`, evento `process:log`, `rescue_protected_branch_push` + test integración con hook `GH013` | `anvil_run_harness` (`31/31` tests Rust + `pnpm build`) | ✅ |
| `TASK-045` | `CHANGE-030` | `ActivityLogDrawer.tsx` (`⌘J`), `ProtectedBranchRescueModal.tsx`, guardia preventiva `protectMainBranch` en `App.tsx` y `SettingsModal.tsx` | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-046` | `CHANGE-031` | Documentación técnica `etapa-11-consola-procesos-y-ramas-protegidas.md`, actualización de `README.md` y cierre de `SPEC-011` | `anvil_run_harness` (`cargo test && pnpm build`) | ✅ |
