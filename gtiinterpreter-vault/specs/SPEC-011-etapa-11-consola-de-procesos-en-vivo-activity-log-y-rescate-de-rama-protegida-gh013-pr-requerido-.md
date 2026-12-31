---
id: SPEC-011
title: >-
  Etapa 11 — Consola de Procesos en Vivo (Activity Log) y Rescate de Rama
  Protegida (GH013 / PR Requerido)
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    Cada comando Git CLI, llamada a API de hosting remoto y evento del motor IA
    Local se registra en tiempo real (Running, Success, Error) con comando
    sanitizado (sin tokens ni secretos), duración en ms, código de salida y
    stdout/stderr completos.
  - >-
    La UI incluye una Consola de Procesos colapsable en la parte inferior (>_
    Procesos / Logs, atajo ⌘J / Ctrl+J) con indicador en vivo cuando un proceso
    está corriendo, badge de error, filtros por origen/estado, vista expandible
    de stdout/stderr y botones Copiar/Limpiar.
  - >-
    Cuando un git push es rechazado por reglas de rama protegida (GH013,
    'Changes must be made through a pull request', 'protected branch hook
    declined'), GitLoom ofrece rescate en 1 clic: crea y cambia a una rama nueva
    con los commits locales, restaura la rama protegida local a su upstream (git
    branch -f <rama> <upstream>) y hace push -u de la nueva rama.
  - >-
    GitPreferences incluye la opción preventiva protectMainBranch para advertir
    u ofrecer crear una rama antes de hacer commit directo sobre la rama
    principal.
  - >-
    La etapa cuenta con pruebas automatizadas y documentación técnica auditada
    de cierre.
tags:
  - etapa-11
  - logs
  - observability
  - protected-branch
  - ux
---
## Objetivo
Brindar **observabilidad total en tiempo real** de todos los procesos internos que ejecuta **GitLoom** (comandos `git`, llamadas HTTP a proveedores remotos y ciclo de vida/descargas del Sidecar de IA Local) mediante una **Consola de Procesos (`>_ Activity Log`)** integrada, además de incorporar **protección preventiva y rescate en 1 clic** cuando el usuario intenta subir commits directos a una rama protegida (`master`/`main` con regla de Pull Request obligatorio).

## Arquitectura Hexagonal
1. **Dominio (`crates/domain`):**
   - `ProcessLogSource` (`Git`, `HostingApi`, `LocalAi`), `ProcessLogStatus` (`Running`, `Success`, `Error`) y `ProcessLogEntry` (`id`, `timestamp_ms`, `source`, `title`, `command`, `repo_path`, `status`, `duration_ms`, `exit_code`, `stdout`, `stderr`).
   - Extensión de `GitPreferences` con `protect_main_branch: bool` (`#[serde(default)]`, `false` por defecto para no bloquear flujos existentes, activable desde `Configuración → Git & Flujo`).
   - `ProtectedBranchRescueResult` (`new_branch`, `reset_branch`, `reset_to_ref`, `pushed`).
2. **Aplicación (`crates/application`):**
   - `ProcessLogPort` (`record_start`, `record_finish`, `list_entries`, `clear_entries`) y `ActivityLogSlice`.
   - Método `rescue_protected_branch_push(repo_path, protected_branch, new_branch, push_new_branch)` en `BranchesSlice` (valida nombres, crea/hace checkout de `new_branch` conservando `HEAD`, reposiciona la rama protegida local a su upstream `origin/<protected_branch>` si existe mediante `force_Reset_branch` / `git branch -f`, y ejecuta `push -u origin <new_branch>`).
3. **Infraestructura (`crates/infra-git` & `apps/desktop/src-tauri`):**
   - `ProcessLogCollector` thread-safe con ring-buffer en memoria (máx. 300 entradas) que emite el evento Tauri `process:log` en vivo al iniciar (`Running`) y al finalizar (`Success` / `Error`), garantizando cero exposición de `GITLOOM_ASKPASS_TOKEN` o tokens HTTP.
   - Instrumentación automática en `GitCliCommandAdapter` y `HttpRemoteHostingAdapter` (y reutilizable por `LlamaSidecarManager` en `SPEC-006`).
4. **UI (`apps/desktop/src/features/logs/` y `branches/`):**
   - `ActivityLogDrawer.tsx`: panel inferior colapsable (`>_ Logs`, `⌘J` / `Ctrl+J`) con spinner en vivo cuando hay procesos `Running`, badge de errores recientes, filtro (`Todos`, `Git`, `API`, `IA`, `Errores`), detalle `stdout`/`stderr` monoespaciado, `Copy` y `Clear`.
   - `ProtectedBranchRescueModal.tsx`: se activa automáticamente cuando `git push` devuelve violación de rama protegida (`GH013` / `pull request` / `protected branch`), sugiriendo nombre de rama (`feat/...`) para rescatar y subir en 1 clic, más confirmación preventiva al commitear sobre la rama principal si `protectMainBranch` está activo.
