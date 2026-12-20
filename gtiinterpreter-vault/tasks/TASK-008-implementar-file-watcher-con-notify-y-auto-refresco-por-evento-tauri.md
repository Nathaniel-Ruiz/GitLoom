---
id: TASK-008
title: Implementar File Watcher con notify y auto-refresco por evento Tauri
specId: SPEC-003
assignedBrain: developer
status: pending
testCommand: cargo check --offline && pnpm --dir apps/desktop build
dependencies: []
---
Implementar observación automática de archivos del repositorio (Event-Driven):

1. Agregar el crate `notify` (y `notify-debouncer-mini` o debounce manual de 300ms) en `apps/desktop/src-tauri/Cargo.toml`.
2. Crear un `RepoWatcher` gestionado en `AppState` que observe el directorio del repo activo (ignorando `.git/objects` y `.git/logs` ruidosos para evitar bucles) y emita el evento Tauri `repo:changed`.
3. Iniciar/reemplazar el watcher al ejecutar `open_repository` y suscribirse con `listen("repo:changed", ...)` en `App.tsx` para refrescar el snapshot automáticamente sin bloquear el hilo principal.
