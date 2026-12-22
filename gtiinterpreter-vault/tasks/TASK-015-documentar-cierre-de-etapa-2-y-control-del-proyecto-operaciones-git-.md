---
id: TASK-015
title: Documentar cierre de Etapa 2 y control del proyecto (Operaciones Git)
specId: SPEC-002
assignedBrain: documenter
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-005
  - TASK-006
  - TASK-007
  - TASK-018
---
Consolidar la documentación y control del proyecto al cierre de la **Etapa 2 (SPEC-002)**:

1. Documentar en `gtiinterpreter-vault/docs/etapa-2-operaciones-git.md` el catálogo completo de puertos CQRS (`GitQueryPort` / `GitCommandPort`), comandos Tauri IPC, y flujos de usuario (menú contextual, merge, cherry-pick, reset, stash, amend y staging por hunk).
2. Auditar que todos los `CHANGE-XXX.md` de la Etapa 2 estén completos y con pruebas verificadas.
3. Actualizar `README.md` raíz y sincronizar el Dashboard en `gtiinterpreter-vault/README.md`.
