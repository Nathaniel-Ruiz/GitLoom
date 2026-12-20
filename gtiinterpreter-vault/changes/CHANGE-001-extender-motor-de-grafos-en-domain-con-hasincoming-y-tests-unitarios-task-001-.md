---
id: CHANGE-001
timestamp: '2026-12-20T06:58:08.932Z'
taskId: TASK-001
specId: SPEC-001
authorBrain: developer
type: feat
summary: >-
  Extender motor de grafos en domain con hasIncoming y tests unitarios
  (TASK-001)
files:
  - path: crates/domain/src/graph.rs
    action: modified
  - path: apps/desktop/src/shared/types.ts
    action: modified
---
Se añadió `has_incoming: bool` (`hasIncoming` en camelCase JSON) a `GraphRow` en `crates/domain/src/graph.rs`, calculado a partir de `!matching_indices.is_empty()` en `build_commit_graph` para distinguir puntas de rama de nodos con conector vertical superior. Se ampliaron los tests unitarios de dominio cubriendo historial lineal, merges convergentes y forks paralelos, y se actualizó el contrato `GraphRow` en `apps/desktop/src/shared/types.ts`. Verificado con `cargo test --offline` (3/3 domain + 1/1 infra-git) y `pnpm --dir apps/desktop build`.
