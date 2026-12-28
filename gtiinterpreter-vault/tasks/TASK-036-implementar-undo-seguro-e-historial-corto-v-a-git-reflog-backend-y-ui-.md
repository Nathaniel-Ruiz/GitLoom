---
id: TASK-036
title: Implementar Undo seguro e historial corto vía Git Reflog (backend y UI)
specId: SPEC-009
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies: []
---
Implementar **Undo seguro vía Git Reflog** de punta a punta:

1. Definir `ReflogEntry` (`index`, `old_oid`, `new_oid`, `short_new_oid`, `message`, `timestamp`) en `crates/domain/src/model.rs`.
2. Añadir `list_reflog(repo_path, limit)` a `GitQueryPort` e implementarlo con `git2::Repository::reflog("HEAD")` en `crates/infra-git/src/query_git2.rs`.
3. Exponer `list_reflog` en `CommitsSlice` y comandos Tauri IPC (`get_reflog`), reutilizando `reset_to_commit` (`Soft`/`Mixed`) para restaurar `HEAD@{1}` o una entrada seleccionada del reflog de forma segura.
4. Agregar el botón/modal rápido **`↶ Undo / Reflog`** en la barra superior de `App.tsx` + test de integración en `crates/infra-git/tests/integration.rs`.
