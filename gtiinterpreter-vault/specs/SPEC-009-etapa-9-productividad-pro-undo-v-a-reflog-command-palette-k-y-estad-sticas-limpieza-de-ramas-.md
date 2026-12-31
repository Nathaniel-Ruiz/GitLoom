---
id: SPEC-009
title: >-
  Etapa 9 — Productividad Pro (Undo vía Reflog, Command Palette ⌘K y
  Estadísticas + Limpieza de Ramas)
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    Existe soporte de Undo seguro basado en Git Reflog (lectura de entradas
    recientes de HEAD con git2 y restauración controlada en 1 clic con
    confirmación cuando haya cambios sin guardar).
  - >-
    Existe una vista ligera de Estadísticas del Repositorio (heatmap de
    actividad de commits, autores, archivos frecuentes) junto con detector y
    limpieza segura de ramas locales ya fusionadas en la rama principal.
  - >-
    Presionar ⌘K / Ctrl+K abre una Command Palette rápida sobre <dialog> nativo
    que permite buscar y ejecutar acciones (cambiar rama, cambiar tema
    Oscuro/Gris/Claro, abrir repo reciente, abrir PR/Configuración/Estadísticas,
    Stash, Fetch/Pull/Push y Undo) solo con teclado.
  - >-
    Todos los tests de Rust y el build de TypeScript/Vite pasan sin errores ni
    warnings.
tags:
  - etapa-9
  - reflog-undo
  - command-palette
  - insights
  - branch-cleanup
---
## Objetivo
Añadir tres herramientas de productividad diaria de alto impacto y cero sobrecarga en reposo dentro de **GitLoom**:
1. **`↶ Undo` seguro vía Git Reflog:** historial corto de movimientos de `HEAD` para revertir un `commit`, `amend`, `reset` o `merge` accidental sin miedo.
2. **Command Palette (`⌘K` / `Ctrl+K`):** lanzador universal por teclado estilo Raycast/Linear.
3. **Estadísticas del Repo & Limpieza de Ramas (*Insights & Cleanup*):** heatmap personal de actividad, top contribuciones/archivos y eliminación en lote de ramas locales ya mergeadas en la rama base.

## Arquitectura Hexagonal
- **Dominio (`crates/domain`):** `ReflogEntry` (`index`, `old_oid`, `new_oid`, `action`, `message`, `timestamp`), `RepoInsights` (`daily_activity`, `top_authors`, `total_commits_scanned`, `merged_branches: Vec<String>`).
- **Puertos (`crates/application`):**
  - `GitQueryPort`: `list_reflog(repo_path, limit)` y `compute_repo_insights(repo_path, base_branch, max_commits)`.
  - `GitCommandPort`: `delete_local_branch(repo_path, branch_name, force)`.
- **UI (`apps/desktop/src/features/`):**
  - Botón/popover `↶ Undo` en la barra superior con vista de las últimas acciones del `reflog`.
  - Modal/vista `RepoInsightsModal.tsx` con heatmap SVG ligero + lista de ramas obsoletas listas para limpiar.
  - `CommandPalette.tsx` (`⌘K` / `Ctrl+K`) con navegación por teclado (`↑`/`↓`/`Enter`/`Esc`) e indexación de ramas, repos recientes, temas y comandos.
