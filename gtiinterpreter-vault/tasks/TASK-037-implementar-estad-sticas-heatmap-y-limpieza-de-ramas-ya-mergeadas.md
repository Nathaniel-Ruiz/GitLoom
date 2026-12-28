---
id: TASK-037
title: Implementar Estadísticas (Heatmap) y limpieza de ramas ya mergeadas
specId: SPEC-009
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-031
---
Implementar **Estadísticas del Repositorio (Heatmap) y Limpieza de Ramas Obsoletas**:

1. Definir `DailyCommitCount`, `AuthorCount` y `RepoInsights` (`daily_activity`, `top_authors`, `total_commits`, `merged_branches: Vec<String>`) en `crates/domain/src/model.rs`.
2. Implementar `compute_repo_insights(repo_path, base_branch, max_commits)` en `GitQueryPort` / `Git2QueryAdapter` (calculando actividad por fecha, top autores y ramas locales cuyos tips ya son ancestros de `base_branch` vía `graph_descendant_of`) y `delete_local_branch(repo_path, branch_name)` (`git branch -d`) en `GitCommandPort` / `GitCliCommandAdapter`.
3. Exponer los comandos Tauri IPC (`get_repo_insights`, `delete_merged_branches`) y construir `apps/desktop/src/features/insights/RepoInsightsModal.tsx` con heatmap SVG ligero de contribuciones, resumen de autores y limpieza en 1 clic de ramas ya fusionadas.
