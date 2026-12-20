---
id: TASK-016
title: Documentar cierre de Etapa 3 y control del proyecto (Watcher y UX)
specId: SPEC-003
assignedBrain: documenter
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-008
  - TASK-009
  - TASK-010
---
Consolidar la documentación y control del proyecto al cierre de la **Etapa 3 (SPEC-003)**:

1. Documentar en `gtiinterpreter-vault/docs/etapa-3-ux-watcher-diff.md` el flujo Event-Driven del File Watcher (`notify` → evento Tauri `repo:changed`), la tabla oficial de atajos de teclado (`⌘`/`Ctrl`), la persistencia de paneles redimensionables y el motor de Diff Side-by-Side.
2. Auditar la trazabilidad de `CHANGE-XXX.md` y criterios de aceptación de `SPEC-003`.
3. Actualizar `README.md` raíz y sincronizar el Dashboard en `gtiinterpreter-vault/README.md`.
