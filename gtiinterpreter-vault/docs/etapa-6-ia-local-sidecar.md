# Etapa 6 — IA Local On-Demand (Sidecar `llama-server` 1.5B/0.5B y Merge Conflicts · `SPEC-006`)

Documento de cierre técnico, catálogo de modelos cuantizados GGUF, ciclo de vida del subproceso Sidecar On-Demand con liberación total de RAM, contratos OpenAI Chat Completions, motor puro de resolución de conflictos y auditoría de trazabilidad correspondiente a la **Etapa 6** de **GitLoom**.

---

## 1. Catálogo de Modelos Internos y Huella de Recursos

GitLoom mantiene su consumo base en reposo (~110 MB de RAM) desacoplando la inferencia local en un subproceso **`llama-server` On-Demand** que solo vive mientras el usuario solicita asistencia activa:

| Tier (`AiModelTier`) | Archivo GGUF (`Q4_K_M`) | Peso en Disco | RAM en Reposo | RAM Temporal Activa | Recomendación |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **`light` (Recomendado)** | `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf` | `~980 MB` | **`0 MB` extra** | `~1,200 MB` | Mejor comprensión de diffs multi-archivo, bloques de conflicto y futuras plantillas PR. |
| **`ultralight`** | `Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf` | `~390 MB` | **`0 MB` extra** | `~550 MB` | Respuesta sub-segundo y huella mínima para laptops con poca memoria disponible. |

---

## 2. Arquitectura Hexagonal y Ciclo de Vida On-Demand (`crates/infra-ai`)

```mermaid
stateDiagram-v2
    [*] --> NotInstalled: Sin binario o GGUF local
    NotInstalled --> Downloading: ai_download_setup(tier)
    Downloading --> Sleeping: Descarga atómica .part -> final (ai:download-progress 100%)
    Sleeping --> Running: ✨ AI Commit / ✨ Suggest AI Merge (puerto libre 127.0.0.1 + /health)
    Running --> Running: Nueva solicitud (renueva last_used)
    Running --> Sleeping: Watchdog >= 150s sin uso o botón "Dormir ahora" (kill + wait -> 0 MB RAM)
    Running --> [*]: Cierre de GitLoom (Drop determinista)
```

### Componentes Clave
1. **Dominio Puro (`crates/domain/src/ai.rs` y `conflict.rs`):**
   - `AiModelTier`, `AiModelSpec`, `AiRuntimeState`, `AiRuntimeStatus` (`DEFAULT_AI_IDLE_TIMEOUT_SECS = 150`), `AiDownloadProgress` y `ConflictResolutionSuggestion`.
   - `parse_conflict_blocks` y `apply_conflict_resolution`: parser/resolvedor 100% puro sin I/O para marcadores `<<<<<<<` / `=======` / `>>>>>>>` y `diff3` (`|||||||`), preservando finales de línea (`LF` / `CRLF`), lados vacíos (`0` líneas vs líneas en blanco) y capturando 5 líneas de contexto antes y después de cada conflicto.
2. **Casos de Uso (`crates/application/src/slices/ai.rs` y `conflicts.rs`):**
   - **`AiSlice`:** trunca inteligentemente el diff staged (`MAX_DIFF_EXCERPT_CHARS = 6,000`, `MAX_LINES_PER_HUNK = 60`), resume automáticamente lockfiles ruidosos (`pnpm-lock.yaml`, `Cargo.lock`, `package-lock.json`, etc.) y binarios, y limpia *code fences* o comillas sobrantes.
   - **`ConflictsSlice` + `LocalRepoFileAdapter`:** valida rutas relativas contra *path traversal* y acceso a `.git/`, aplica `Ours`, `Theirs`, `Both` o `Custom(String)` sobre un bloque individual y permite marcar resuelto + `git add` cuando quedan `0` conflictos.
3. **Adaptador Sidecar & Descarga Interna (`crates/infra-ai/`):**
   - **`downloader.rs`:** consulta la última release oficial de `ggml-org/llama.cpp` para descargar y extraer automáticamente `llama-server` junto con sus librerías compartidas (`.dylib` / `.so` / `.dll` / `.metal`) en `app_data_dir()/ai/bin/` (o reutiliza `llama-server` si ya existe en el sistema), y descarga el `.gguf` elegido en `app_data_dir()/ai/models/` vía streaming `ureq` en bloques de `64 KB` con renombrado atómico `.part`.
   - **`openai_client.rs`:** cliente estándar **OpenAI Chat Completions** (`POST http://127.0.0.1:<port>/v1/chat/completions`, `temperature: 0.2`, `stream: false`) cumpliendo el protocolo estándar de `AGENTS.md`.
   - **`sidecar.rs` (`LlamaSidecarManager`):** asigna puerto efímero libre en `127.0.0.1`, verifica `/health`, registra cada operación en vivo en **`ProcessLogPort` (`IA Local` en `>_ Procesos / ⌘J`)**, detiene el motor anterior al cambiar de tier y ejecuta el hilo watchdog de **150 segundos de inactividad** + `Drop`.

---

## 3. Contratos Tauri IPC y Eventos en Tiempo Real

| Contrato | Tipo | Parámetros / Payload | Retorno | Propósito |
| :--- | :---: | :--- | :--- | :--- |
| `ai:download-progress` | Evento | `AiDownloadProgress` | Push en vivo | Progreso byte a byte (`sidecar`, `model`, `complete`) para `<progress>`. |
| `ai_get_status` | Query | `{}` | `AiRuntimeStatus` | Consulta estado actual (`notInstalled`, `downloading`, `sleeping`, `running`) y catálogo. |
| `ai_set_tier` | Command | `{ tier }` | `AiRuntimeStatus` | Cambia preferencia (`light` / `ultralight`), persiste en `config.json` y apaga el otro tier si estaba activo. |
| `ai_download_setup` | Async Cmd | `{ tier }` | `AiRuntimeStatus` | Descarga e instala internamente motor + modelo en `spawn_blocking` sin bloquear la UI. |
| `ai_stop_engine` | Command | `{}` | `AiRuntimeStatus` | Apaga inmediatamente `llama-server` liberando el 100% de la RAM. |
| `ai_generate_commit_message` | Async Cmd | `{ repoPath }` | `string` | Despierta el sidecar y genera un mensaje Conventional Commit desde el diff staged. |
| `ai_suggest_conflict_resolution` | Async Cmd | `{ repoPath, filePath, blockIndex }` | `ConflictResolutionSuggestion` | Genera propuesta de código fusionado + explicación breve de 1 línea. |
| `get_file_conflicts` | Query | `{ repoPath, filePath }` | `FileConflictsReport` | Parsea bloques de conflicto, números de línea y contexto de un archivo. |
| `resolve_conflict_block` | Command | `{ repoPath, filePath, blockIndex, choice, autoStageWhenClear }` | `ConflictResolutionResult` | Resuelve un bloque (`ours`, `theirs`, `both`, `custom`) en disco. |

---

## 4. Componentes UI (`apps/desktop/src/features/`)

- **`ai/AiModelManagerSection.tsx` y `ai/AiSetupModal.tsx`:** gestor compartido entre el asistente modal `<dialog>` y `Configuración (⌘,) → IA Local`, con barra `<progress>` nativa accesible e interruptor instantáneo *Dormir ahora (Liberar RAM)*.
- **`staging/StagingPanel.tsx`:** botón **`✨ AI Commit`** integrado en el compositor de commits con apertura automática de `AiSetupModal` en el primer uso y enfoque automático del textarea al recibir el borrador.
- **`conflicts/ConflictResolverView.tsx`:** visor adaptable por CSS Container Query (`@container (min-width: 520px)`) que se abre automáticamente al seleccionar un archivo `conflicted`, ofreciendo *Accept Current*, *Accept Incoming*, *Accept Both*, **`✨ Suggest AI Merge`** con vista previa editable y **`Mark Resolved & Stage`** al llegar a `0` conflictos.

---

## 5. Matriz de Trazabilidad y Auditoría (`SPEC-006`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-023` | `CHANGE-028` | Catálogo `AiModelTier` (`1.5B`/`0.5B`), parser puro `conflict.rs`, puertos `AiAssistantPort`/`RepoFilePort` y slices `AiSlice` + `ConflictsSlice` | `anvil_run_harness` (`17/17` tests) | ✅ |
| `TASK-024` | `CHANGE-032` | Crate `crates/infra-ai` (`LlamaSidecarManager` On-Demand 150s, cliente OpenAI `/v1/chat/completions`, descarga streaming) + 8 comandos Tauri IPC | `anvil_run_harness` (`33/33` tests Rust + `pnpm build`) | ✅ |
| `TASK-025` | `CHANGE-033` | `AiModelManagerSection.tsx`, `AiSetupModal.tsx`, pestaña `IA Local` en `SettingsModal.tsx` y botón `✨ AI Commit` en `StagingPanel.tsx` | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-026` | `CHANGE-034` | `ConflictResolverView.tsx` con container queries, acciones 1-clic, `✨ Suggest AI Merge` editable y `Mark Resolved & Stage` | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-027` | `CHANGE-035` | Documentación técnica `etapa-6-ia-local-sidecar.md`, actualización de `README.md` y cierre de `SPEC-006` | `anvil_run_harness` (`cargo test && pnpm build`) | ✅ |
