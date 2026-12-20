---
id: TASK-004
title: 'Implementar CQRS backend para merge, cherry-pick y reset'
specId: SPEC-002
assignedBrain: developer
status: pending
testCommand: cargo test --offline -p infra-git
dependencies: []
---
Extender la arquitectura CQRS y los vertical slices para soportar `merge`, `cherry-pick` y `reset`:

1. Añadir `merge_branch`, `cherry_pick` y `reset_to_commit` (con modo `soft` / `mixed` / `hard` en `domain::model`) a `GitCommandPort` en `crates/application/src/ports.rs`.
2. Exponer los casos de uso en `crates/application/src/slices/branches.rs` (`merge`) y un nuevo slice `crates/application/src/slices/commits.rs` (`cherry_pick`, `reset`).
3. Implementar los comandos en `crates/infra-git/src/command_cli.rs` usando `git merge`, `git cherry-pick` y `git reset --<mode>`.
4. Registrar los comandos Tauri en `apps/desktop/src-tauri/src/commands.rs`, `state.rs` y `lib.rs`, y añadir tests de integración en `crates/infra-git/tests/integration.rs`.
