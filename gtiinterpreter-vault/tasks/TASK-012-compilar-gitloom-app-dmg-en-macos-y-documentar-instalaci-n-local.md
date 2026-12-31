---
id: TASK-012
title: Compilar GitLoom.app/.dmg en macOS y documentar instalación local
specId: SPEC-004
assignedBrain: qa
status: running
testCommand: pnpm --dir apps/desktop tauri build
dependencies:
  - TASK-011
  - TASK-013
  - TASK-022
  - TASK-027
  - TASK-030
  - TASK-035
  - TASK-039
---
Generar y validar el paquete final de escritorio en macOS:

1. Ejecutar `pnpm --dir apps/desktop tauri build` para generar `GitLoom.app` y el `.dmg` en `target/release/bundle/`.
2. Verificar que el binario final arranca correctamente, muestra el ícono de GitLoom en el Dock y abre un repositorio local real.
3. Documentar el comando de build de producción y cómo copiar `GitLoom.app` a `/Applications` en `README.md`.
