---
id: TASK-035
title: Documentar cierre de Etapa 8 y control del proyecto (Plantillas PR con IA)
specId: SPEC-008
assignedBrain: documenter
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-034
---
Consolidar la documentación y control del proyecto al cierre de la **Etapa 8 (SPEC-008 — Plantillas de Pull Request con IA Local)**:

1. Documentar en `gtiinterpreter-vault/docs/etapa-8-pr-templates-ia.md` las plantillas estándar (`Feature`, `Fix`, `Hotfix`, `Update`), la autodetección de plantillas del repositorio, el algoritmo `compare_branches`, el prompt del Sidecar IA y los enlaces de creación de PR/MR por proveedor.
2. Auditar los `CHANGE-XXX.md` de la Etapa 8, marcar `SPEC-008` como `completed`, actualizar `README.md` raíz y sincronizar `gtiinterpreter-vault/README.md`.
