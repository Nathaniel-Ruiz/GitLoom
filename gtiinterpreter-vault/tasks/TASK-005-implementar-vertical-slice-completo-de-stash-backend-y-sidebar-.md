---
id: TASK-005
title: Implementar vertical slice completo de Stash (backend y Sidebar)
specId: SPEC-002
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies: []
---
Implementar soporte completo de `git stash` de punta a punta:

1. Definir `StashEntry` (`index`, `message`, `oid`) en `crates/domain/src/model.rs`.
2. Añadir `list_stashes` en `GitQueryPort` (implementado con `git2` o `git stash list`) y `stash_save`, `stash_apply`, `stash_pop`, `stash_drop` en `GitCommandPort`.
3. Crear el slice `crates/application/src/slices/stash.rs` e incluir `stashes` en `RepoSnapshot`.
4. Exponer los comandos Tauri y añadir la sección `Stashes` en `apps/desktop/src/features/sidebar/Sidebar.tsx` + botón rápido de Stash en la barra superior.
