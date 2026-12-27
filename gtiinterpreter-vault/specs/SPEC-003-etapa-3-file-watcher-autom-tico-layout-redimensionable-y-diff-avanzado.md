---
id: SPEC-003
title: 'Etapa 3 — File Watcher Automático, Layout Redimensionable y Diff Avanzado'
status: completed
version: 1.1.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    Un adaptador Event-Driven con el crate notify observa cambios en el
    repositorio activo (con debounce de 300ms ignorando .git/objects
    innecesarios) y emite un evento Tauri repo:changed para refrescar
    automáticamente sin pulsar Refresh.
  - >-
    Los 3 paneles principales (Sidebar, Grafo e Inspector) son redimensionables
    arrastrando sus divisores y persisten su ancho en el almacenamiento local.
  - >-
    Atajos de teclado nativos funcionan en toda la app: ⌘R (refrescar), ⌘F
    (enfocar filtro de commits), ⌘B (nueva rama) y Escape para limpiar filtros.
  - >-
    DiffViewer ofrece toggle entre vista Unificada y Side-by-Side, resaltado de
    sintaxis ligero y archivos colapsables (collapse/expand individual, botón
    Collapse all / Expand all y auto-colapsado de lockfiles o diffs extensos).
tags:
  - etapa-3
  - event-driven
  - ux
  - diff
---
## Objetivo
Elevar la fluidez diaria de **GitLoom** para que reaccione automáticamente a cambios del editor externo y ofrezca ergonomía de herramienta nativa de escritorio.

## Arquitectura Event-Driven & UI
- **Watcher (`crates/infra-git` / `apps/desktop/src-tauri`):**
  - Puerto opcional o servicio `RepoWatcher` usando `notify` (con debounce de ~300ms) que al abrir un repo inicia la observación y emite el evento Tauri `repo:changed`.
  - Al cambiar de repo o cerrar ventana, libera el watcher anterior limpiamente.
- **Layout Redimensionable (`apps/desktop/src/App.tsx`):**
  - Divisores arrastrables con puntero entre Sidebar ↔ Grafo y Grafo ↔ Inspector, respetando anchos mínimos y guardando preferencias.
- **Diff Avanzado (`apps/desktop/src/features/diff/`):**
  - Modo *Side-by-Side* alineando líneas `old` y `new` por hunk, *syntax highlighting* ligero y colapsado por archivo (`Collapse all` / `Expand all` + auto-collapse para lockfiles como `Cargo.lock` / `pnpm-lock.yaml` o diffs muy extensos).
