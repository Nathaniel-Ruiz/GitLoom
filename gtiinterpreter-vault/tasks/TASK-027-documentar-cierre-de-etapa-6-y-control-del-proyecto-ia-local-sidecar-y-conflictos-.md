---
id: TASK-027
title: >-
  Documentar cierre de Etapa 6 y control del proyecto (IA Local Sidecar y
  Conflictos)
specId: SPEC-006
assignedBrain: documenter
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-026
---
Consolidar la documentación y control del proyecto al cierre de la **Etapa 6 (SPEC-006 — IA Local On-Demand y Merge Conflicts)**:

1. Documentar en `gtiinterpreter-vault/docs/etapa-6-ia-local-sidecar.md` el ciclo de vida del Sidecar `llama-server` On-Demand (auto-apagado 150s, comparativa de RAM/disco `1.5B` vs `0.5B`), el contrato `/v1/chat/completions`, el parser de conflictos y los comandos Tauri IPC.
2. Auditar los `CHANGE-XXX.md` de la Etapa 6, marcar `SPEC-006` como `completed`, actualizar `README.md` raíz y sincronizar `gtiinterpreter-vault/README.md`.
