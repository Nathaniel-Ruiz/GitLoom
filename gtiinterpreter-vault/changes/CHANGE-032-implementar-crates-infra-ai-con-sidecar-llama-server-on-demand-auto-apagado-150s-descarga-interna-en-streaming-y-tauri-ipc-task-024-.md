---
id: CHANGE-032
timestamp: '2026-12-30T20:09:52.495Z'
taskId: TASK-024
specId: SPEC-006
authorBrain: developer
type: feat
summary: >-
  Implementar crates/infra-ai con Sidecar llama-server On-Demand (auto-apagado
  150s), descarga interna en streaming y Tauri IPC (TASK-024)
files:
  - path: Cargo.toml
    action: modified
  - path: crates/infra-ai/Cargo.toml
    action: created
  - path: crates/infra-ai/src/lib.rs
    action: created
  - path: crates/infra-ai/src/downloader.rs
    action: created
  - path: crates/infra-ai/src/openai_client.rs
    action: created
  - path: crates/infra-ai/src/sidecar.rs
    action: created
  - path: apps/desktop/src-tauri/Cargo.toml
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
Implementación del crate **`crates/infra-ai`** con el gestor **Sidecar `llama-server` On-Demand**, descarga interna en streaming y comandos Tauri IPC (`SPEC-006` / `TASK-024`):

1. **`crates/infra-ai`:**
   - `downloader.rs`: `stream_download_to_file` (descarga atómica vía `.part` con progreso byte a byte `AiDownloadProgress`), `select_llama_release_asset_url` (resolución multiplataforma `macos-arm64`, `macos-x64`, `win-cpu-x64`, `ubuntu-x64` desde `ggml-org/llama.cpp`) y `download_and_extract_llama_sidecar` (extracción automática de `llama-server` + librerías dinámicas compartidas en `app_data_dir()/ai/bin/`).
   - `openai_client.rs`: cliente estándar **OpenAI Chat Completions** (`POST /v1/chat/completions` con `temperature: 0.2`), constructores de prompts para Conventional Commits y Merge Conflicts, y parser `parse_conflict_ai_reply`.
   - `sidecar.rs`: `LlamaSidecarManager` implementando `AiAssistantPort` con arranque bajo demanda en puerto libre `127.0.0.1`, espera de readiness `/health`, trazabilidad en vivo en `ProcessLogPort` (`ProcessLogSource::LocalAi`), **watchdog de auto-apagado por inactividad (150s por defecto)** y limpieza determinista en `Drop` al cerrar GitLoom.
2. **Tauri Composition Root, IPC y Frontend (`apps/desktop`):**
   - Wiring en `AppState`, emisión de eventos `ai:download-progress` y `process:log` en `lib.rs`, 8 comandos IPC (`ai_get_status`, `ai_set_tier`, `ai_download_setup` async, `ai_stop_engine`, `ai_generate_commit_message` async, `ai_suggest_conflict_resolution` async, `get_file_conflicts`, `resolve_conflict_block`) y contratos/wrappers en `types.ts` e `ipc.ts`.
