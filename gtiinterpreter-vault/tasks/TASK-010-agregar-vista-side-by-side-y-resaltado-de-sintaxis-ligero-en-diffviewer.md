---
id: TASK-010
title: >-
  Agregar Diff colapsable, vista Side-by-Side y resaltado de sintaxis en
  DiffViewer
specId: SPEC-003
assignedBrain: developer
status: passed
testCommand: pnpm --dir apps/desktop build
dependencies: []
---
Extender `apps/desktop/src/features/diff/DiffViewer.tsx` con:

1. Toggle limpio **Unified / Split (Side-by-Side)** en el encabezado del visor de diffs.
2. Algoritmo de emparejamiento de líneas eliminadas y agregadas consecutivas dentro de cada hunk para mostrarlas alineadas izquierda/derecha en modo Split.
3. Resaltado de sintaxis ligero (keywords, strings, comentarios, números) basado en la extensión del archivo (`.rs`, `.ts`, `.tsx`, `.js`, `.json`, `.toml`, `.css`, `.md`) sin introducir dependencias pesadas.
4. **Archivos colapsables:** clic en el encabezado de cada archivo para colapsar/expandir (conservando nombre y `+N / -M`), botón **Collapse all / Expand all** en el header cuando haya múltiples archivos y auto-colapsado inteligente de lockfiles (`Cargo.lock`, `pnpm-lock.yaml`, `package-lock.json`) o diffs muy largos.
