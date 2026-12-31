---
id: CHANGE-043
timestamp: '2026-12-31T08:37:34.325Z'
taskId: TASK-037
specId: SPEC-009
authorBrain: developer
type: feat
summary: >-
  Implementar Estadísticas del Repositorio (Heatmap SVG, autores, archivos
  frecuentes) y limpieza segura de ramas fusionadas (TASK-037)
files:
  - path: crates/domain/src/model.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/branches.rs
    action: modified
  - path: crates/infra-git/src/query_git2.rs
    action: modified
  - path: crates/infra-git/src/command_cli.rs
    action: modified
  - path: crates/infra-git/tests/integration.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src-tauri/src/lib.rs
    action: modified
  - path: apps/desktop/src/shared/types.ts
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: apps/desktop/src/features/insights/RepoInsightsModal.tsx
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
---
Implementadas Estadísticas del Repositorio (`RepoInsights`: actividad diaria `unix_epoch_to_ymd`, top autores, archivos más frecuentes por diff rápido de árboles y detección de ramas locales fusionadas con `graph_descendant_of`) y limpieza segura de ramas obsoletas (`git branch -d`) en lote o individual, expuestas vía Tauri IPC (`get_repo_insights`, `delete_local_branch`, `delete_merged_branches`), `RepoInsightsModal.tsx` con heatmap SVG de 20 semanas + test de integración `repo_insights_and_merged_branch_cleanup_roundtrip`.
