---
id: TASK-001
title: Extender motor de grafos en domain con hasIncoming y tests
specId: SPEC-001
assignedBrain: developer
status: completed
testCommand: cargo test --offline -p domain
dependencies: []
---
Extender `GraphRow` en `crates/domain/src/graph.rs` con el campo booleano `has_incoming` (serializado como `hasIncoming`) que indique si el carril del commit recibe una línea vertical desde la fila superior, garantizando que las líneas verticales no se corten sobre nodos de ramas activas.

Pasos:
1. Añadir `pub has_incoming: bool` a `GraphRow` en `crates/domain/src/graph.rs`.
2. Calcular `has_incoming = !matching_indices.is_empty()` en `build_commit_graph`.
3. Añadir tests unitarios cubriendo historial lineal, múltiples forks paralelos y merges convergentes (verificando `has_incoming`, `lane` y `edges`).
4. Actualizar el tipo `GraphRow` en `apps/desktop/src/shared/types.ts` agregando `hasIncoming: boolean`.
