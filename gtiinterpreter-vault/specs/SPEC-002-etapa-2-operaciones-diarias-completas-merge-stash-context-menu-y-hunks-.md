---
id: SPEC-002
title: 'Etapa 2 — Operaciones Diarias Completas (Merge, Stash, Context Menu y Hunks)'
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    Existen puertos CQRS y vertical slices para merge, cherry-pick, reset, stash
    (save/list/apply/pop/drop), amend commit y stage/unstage por hunk.
  - >-
    El adaptador infra-git implementa cada mutación respetando SSH/hooks del
    usuario y cuenta con tests de integración en repos temporales.
  - >-
    Clic derecho sobre commits o ramas abre un menú contextual accesible con
    acciones reales (Checkout, Crear rama aquí, Merge, Cherry-pick, Copiar SHA).
  - >-
    El panel de staging permite hacer Amend del último commit y hacer
    stage/unstage granular por hunk desde el visor de diffs.
  - >-
    El sidebar muestra la sección de Stashes con acciones rápidas de aplicar,
    pop y eliminar.
tags:
  - etapa-2
  - cqrs
  - git-ops
  - staging
---
## Objetivo
Completar el flujo diario de trabajo con Git dentro de **GitLoom**, cubriendo las operaciones más frecuentes de un cliente visual moderno sin sacrificar simplicidad.

## Arquitectura Hexagonal + CQRS + Vertical Slices
- **Puertos (`crates/application/src/ports.rs`):**
  - `GitQueryPort`: `list_stashes(repo_path)` y soporte de patch raw por hunk.
  - `GitCommandPort`: `merge_branch`, `cherry_pick`, `reset_to_commit`, `stash_save`, `stash_apply`, `stash_pop`, `stash_drop`, `commit_amend`, `apply_patch_to_index` (stage/unstage por hunk).
- **Vertical Slices (`crates/application/src/slices/`):**
  - Ampliar `branches.rs` (`merge`), `staging.rs` (`amend`, `stage_hunk`, `unstage_hunk`), y agregar `stash.rs` y `commits.rs` (`cherry_pick`, `reset`).
- **Infraestructura (`crates/infra-git`):**
  - Lecturas de stash con `git2`; mutaciones y `git apply --cached` vía `git` CLI.
- **UI (`apps/desktop/src/features/`):**
  - Menú contextual en `CommitGraphView` y `Sidebar`.
  - Sección colapsable de `Stashes` en `Sidebar`.
  - Checkbox `Amend` en `StagingPanel` y botones `Stage Hunk` / `Unstage Hunk` en `DiffViewer`.
