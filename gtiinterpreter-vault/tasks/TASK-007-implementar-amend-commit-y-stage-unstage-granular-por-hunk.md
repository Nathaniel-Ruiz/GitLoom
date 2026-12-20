---
id: TASK-007
title: Implementar Amend commit y stage/unstage granular por hunk
specId: SPEC-002
assignedBrain: developer
status: pending
testCommand: cargo test --offline -p infra-git && pnpm --dir apps/desktop build
dependencies: []
---
Agregar soporte para **Amend** del último commit y **stage/unstage por hunk**:

1. Añadir `commit_amend(repo_path, message)` y `apply_hunk_patch(repo_path, patch, reverse)` a `GitCommandPort`, `StagingSlice` y `GitCliCommandAdapter` (`git commit --amend -m ...` y `git apply --cached --unidiff-zero [--reverse]` vía stdin).
2. Exponer `create_commit_amend` y `stage_hunk`/`unstage_hunk` en Tauri (`commands.rs` y `ipc.ts`).
3. Añadir checkbox `Amend last commit` en `StagingPanel.tsx` (precargando el mensaje de HEAD) y botones `Stage hunk` / `Unstage hunk` en cada encabezado de hunk dentro de `DiffViewer.tsx` cuando se inspecciona un archivo del Working Tree.
