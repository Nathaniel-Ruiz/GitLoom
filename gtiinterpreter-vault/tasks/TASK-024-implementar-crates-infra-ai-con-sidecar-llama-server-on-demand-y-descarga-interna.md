---
id: TASK-024
title: >-
  Implementar crates/infra-ai con Sidecar llama-server On-Demand y descarga
  interna
specId: SPEC-006
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-023
---
Implementar el crate `crates/infra-ai` con el gestor **Sidecar On-Demand `llama-server`** y descarga interna:

1. Crear `crates/infra-ai` implementando `AiAssistantPort`:
   - Descarga interna en streaming (con progreso emitido vía evento Tauri `ai:download-progress`) tanto del binario precompilado `llama-server` para el SO/arquitectura actual (si no viene ya en `externalBin` / `app_data_dir()/ai/bin/`) como del modelo GGUF seleccionado (`Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf` recomendado o `Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf` ultraligero).
   - `LlamaSidecarManager`: arranca `llama-server` en un puerto libre de `127.0.0.1` solo bajo demanda, consulta `/v1/chat/completions` (`temperature: 0.2`) y ejecuta un temporizador de **auto-apagado por inactividad (150s)** + limpieza en `Drop` al cerrar GitLoom para devolver el 100% de la RAM al sistema.
2. Exponer los comandos Tauri IPC (`ai_get_status`, `ai_set_tier`, `ai_download_setup`, `ai_stop_engine`, `ai_generate_commit_message`, `ai_suggest_conflict_resolution`, `get_file_conflicts`, `resolve_conflict_block`) y sus wrappers en `types.ts`/`ipc.ts`.
