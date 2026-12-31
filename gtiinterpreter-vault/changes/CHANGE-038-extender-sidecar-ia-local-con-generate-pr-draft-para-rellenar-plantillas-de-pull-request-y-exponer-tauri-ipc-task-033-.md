---
id: CHANGE-038
timestamp: '2026-12-31T03:49:28.488Z'
taskId: TASK-033
specId: SPEC-008
authorBrain: developer
type: feat
summary: >-
  Extender Sidecar IA Local con generate_pr_draft para rellenar plantillas de
  Pull Request y exponer Tauri IPC (TASK-033)
files:
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/ai.rs
    action: modified
  - path: crates/infra-ai/src/openai_client.rs
    action: modified
  - path: crates/infra-ai/src/sidecar.rs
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
Extensión del Sidecar de IA Local (`AiAssistantPort`, `AiSlice`, `crates/infra-ai`) y exposición de comandos Tauri IPC para rellenar plantillas de Pull Request (`SPEC-008` / `TASK-033`):

1. **Puerto y Caso de Uso (`crates/application`):**
   - Añadido `AiAssistantPort::generate_pr_draft(template, comparison) -> DomainResult<GeneratedPrDraft>`.
   - `AiSlice::generate_pr_draft` con validación de diferencias no vacías, sanitización del título y remoción de envoltorios ` ```markdown ` externos sin alterar bloques de código internos.
2. **Sidecar `llama-server` (`crates/infra-ai`):**
   - `build_pr_draft_prompts` adaptado a cada estándar (`Feature`, `Fix`, `Hotfix`, `Update`, `Custom`) respetando el idioma y estructura (`## ...` / `- [ ]`) de la plantilla con presupuesto compacto de commits, archivos y diff (`<= 3,200` chars).
   - `parse_pr_draft_ai_reply` con extracción de `TITLE:` + síntesis automática de título fallback para modelos pequeños y test unitario.
   - `LlamaSidecarManager::generate_pr_draft` trazado en vivo en `ProcessLogPort` (`ProcessLogSource::LocalAi`) y renovación del watchdog de 150s.
3. **Tauri IPC y Contratos TS (`apps/desktop`):**
   - `PullRequestSlice` cableado en `AppState`.
   - Expuestos `list_pr_templates`, `save_custom_pr_template`, `delete_custom_pr_template`, `compare_pr_branches` y `ai_generate_pr_draft` (`spawn_blocking`) + tipos/wrappers en `types.ts` e `ipc.ts`.
