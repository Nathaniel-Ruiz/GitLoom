---
id: CHANGE-035
timestamp: '2026-12-30T23:26:46.872Z'
taskId: TASK-027
specId: SPEC-006
authorBrain: documenter
type: docs
summary: >-
  Documentar cierre de Etapa 6 (IA Local Sidecar On-Demand y Merge Conflicts) y
  cerrar SPEC-006 (TASK-027)
files:
  - path: gtiinterpreter-vault/docs/etapa-6-ia-local-sidecar.md
    action: created
  - path: >-
      gtiinterpreter-vault/specs/SPEC-006-etapa-6-ia-local-on-demand-sidecar-llama-server-1-5b-0-5b-para-commits-y-merge-conflicts-.md
    action: modified
  - path: README.md
    action: modified
---
Documentación técnica y cierre formal de la **Etapa 6 — IA Local On-Demand (Sidecar `llama-server` 1.5B/0.5B y Merge Conflicts · `SPEC-006` / `TASK-027`)**:

1. Redactado `gtiinterpreter-vault/docs/etapa-6-ia-local-sidecar.md` detallando el catálogo GGUF (`1.5B Recomendado` ~980 MB vs `0.5B Ultraligero` ~390 MB), el diagrama de estados del Sidecar On-Demand (0 MB RAM en reposo y watchdog de auto-apagado a los 150s), el contrato OpenAI `/v1/chat/completions`, el parser puro de conflictos y la matriz completa de auditoría (`TASK-023`..`TASK-027`, `CHANGE-028`, `CHANGE-032`..`CHANGE-035`).
2. Marcada `SPEC-006` como `completed` en su frontmatter YAML.
3. Actualizado `README.md` raíz incorporando `crates/infra-ai` en el layout del workspace, los slices de UI `ai`/`conflicts` y marcando completada la Etapa 6 (`SPEC-006`).
