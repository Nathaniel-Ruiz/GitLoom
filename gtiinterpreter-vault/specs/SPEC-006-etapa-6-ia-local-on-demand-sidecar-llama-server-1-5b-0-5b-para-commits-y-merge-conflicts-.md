---
id: SPEC-006
title: >-
  Etapa 6 — IA Local On-Demand (Sidecar llama-server 1.5B/0.5B para Commits y
  Merge Conflicts)
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    El usuario puede elegir dentro de GitLoom entre dos modelos GGUF
    cuantizados: Ligero 1.5B (Recomendado, Qwen2.5-Coder-1.5B Q4_K_M ~980 MB) y
    Ultraligero 0.5B (Qwen2.5-Coder-0.5B Q4_K_M ~390 MB), con descarga interna y
    barra de progreso sin usar terminal.
  - >-
    El motor local corre como subproceso Sidecar llama-server bajo demanda
    (On-Demand) hablando OpenAI Chat Completions (/v1/chat/completions) en
    localhost y se apaga automáticamente tras ~2.5 minutos de inactividad
    devolviendo el 100% de su RAM al sistema operativo.
  - >-
    StagingPanel incluye el botón ✨ AI Commit que genera un mensaje Conventional
    Commit a partir del diff staged truncado inteligentemente.
  - >-
    Al seleccionar un archivo en estado Conflicted, se muestra un visor
    interactivo por bloque de conflicto con acciones Accept Current, Accept
    Incoming, Accept Both y ✨ AI Suggest Resolution con explicación breve y
    previsualización antes de aplicar.
  - Cada fase cuenta con tests automatizados y documentación técnica auditada.
tags:
  - etapa-6
  - local-ai
  - sidecar
  - llama-cpp
  - merge-conflicts
---
## Objetivo
Integrar asistencia de **IA 100% local, privada e interna** dentro de **GitLoom** para redactar mensajes de commit y resolver conflictos de merge, manteniendo el consumo en reposo de la app en ~110 MB de RAM gracias a un subproceso **Sidecar On-Demand** con auto-apagado por inactividad.

## Catálogo de Modelos Internos
1. **`light` — Modelo Ligero (Recomendado por defecto):** `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf` (~980 MB disco, ~1.2 GB RAM temporal mientras genera). Excelente comprensión de diffs y bloques en conflicto.
2. **`ultralight` — Modelo Ultraligero:** `Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf` (~390 MB disco, ~550 MB RAM temporal, respuesta < 1s). Ideal para equipos con poca RAM o commits rápidos.

## Arquitectura Hexagonal + Sidecar On-Demand
- **Dominio (`crates/domain`):** `AiModelTier` (`Light`, `Ultralight`), `AiStatus`, `ConflictBlock` (`id`, `start_line`, `end_line`, `ours_label`, `theirs_label`, `ours_content`, `theirs_content`, `context_before`, `context_after`) + parser puro de archivos con marcadores `<<<<<<<` / `=======` / `>>>>>>>`.
- **Puertos y Slices (`crates/application`):**
  - `AiAssistantPort` (`status`, `download_tier`, `generate_commit_message`, `suggest_conflict_resolution`, `stop_engine`).
  - `AiSlice` y `ConflictsSlice` (resolver bloques individuales y marcar archivo resuelto al quedar 0 conflictos).
- **Infraestructura (`crates/infra-ai`):**
  - `LlamaSidecarManager`: gestiona descarga interna a `app_data_dir()/ai/` emitiendo eventos `ai:download-progress`, levanta `llama-server` en un puerto libre de `127.0.0.1` al recibir una solicitud, consulta `/v1/chat/completions` (`temperature: 0.2`) y ejecuta un watchdog que apaga el subproceso tras **150 segundos sin uso** (y al cerrar la app).
- **UI (`apps/desktop/src/features/ai/` y `conflicts/`):**
  - Asistente interno de activación/cambio de modelo (`1.5B Recomendado` vs `0.5B Ultraligero`) con progreso en tiempo real e indicador de estado del motor (`Dormido · 0 MB` / `Activo`).
  - Botón `✨ AI Commit` en `StagingPanel.tsx`.
  - `ConflictResolverView.tsx` integrado en el Inspector cuando se abre un archivo `conflicted`.
