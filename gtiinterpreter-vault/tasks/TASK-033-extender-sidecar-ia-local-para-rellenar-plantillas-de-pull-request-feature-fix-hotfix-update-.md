---
id: TASK-033
title: >-
  Extender Sidecar IA Local para rellenar plantillas de Pull Request
  (Feature/Fix/Hotfix/Update)
specId: SPEC-008
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-024
  - TASK-032
---
Extender el motor de IA Local (`AiAssistantPort`, `AiSlice` e `infra-ai`) para rellenar plantillas de Pull Request:

1. Añadir `generate_pr_draft(template: &PrTemplate, comparison: &BranchComparison) -> DomainResult<GeneratedPrDraft>` a `AiAssistantPort` y `AiSlice`.
2. En `crates/infra-ai`, construir un prompt estructurado y ligero para el Sidecar `llama-server` (`1.5B` / `0.5B`) que reciba la plantilla Markdown seleccionada (`Feature`, `Fix`, `Hotfix`, `Update` o plantilla del repo), los mensajes de commit de la rama y el resumen de archivos modificados, devolviendo un título limpio tipo Conventional Commit y el cuerpo Markdown con las secciones de la plantilla rellenadas.
3. Exponer los comandos Tauri IPC (`list_pr_templates`, `save_custom_pr_template`, `delete_custom_pr_template`, `compare_pr_branches`, `ai_generate_pr_draft`) y sus wrappers en `types.ts`/`ipc.ts`.
