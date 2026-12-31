---
id: CHANGE-036
timestamp: '2026-12-31T03:10:29.448Z'
taskId: TASK-032
specId: SPEC-008
authorBrain: developer
type: feat
summary: >-
  Implementar plantillas PR estándar/repo/custom, normalizador de URLs web PR/MR
  y comparación base..head con git2 (TASK-032)
files:
  - path: crates/domain/src/pull_request.rs
    action: created
  - path: crates/domain/src/lib.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/pull_request.rs
    action: created
  - path: crates/infra-storage/src/json_store.rs
    action: modified
  - path: crates/infra-git/src/query_git2.rs
    action: modified
  - path: crates/infra-git/tests/integration.rs
    action: modified
---
Implementación de plantillas de Pull Request (estándar, repositorio y personalizadas), normalizador de URLs web de PR/MR y comparación `base..head` con `libgit2` (`SPEC-008` / `TASK-032`):

1. **Dominio (`crates/domain/src/pull_request.rs`):**
   - `PrChangeKind` (`Feature`, `Fix`, `Hotfix`, `Update`, `Custom`), `PrTemplateSource` (`Builtin`, `Repository`, `User`), `PrTemplate`, `PrChangedFile`, `BranchComparison` y `GeneratedPrDraft`.
   - `builtin_pr_templates()` con las 4 plantillas estándar de desarrollo (`Feature`, `Fix`, `Hotfix`, `Update/Refactor`).
   - `normalize_remote_web_url` (SSH SCP-style, `ssh://` con puerto custom y HTTPS con credenciales) y `build_new_pr_web_url` para GitHub, GitLab y Bitbucket.
2. **Puertos, `PullRequestSlice` e Infraestructura (`crates/application`, `crates/infra-storage`, `crates/infra-git`):**
   - `GitQueryPort::compare_branches`, `discover_repo_pr_templates` y `remote_web_url` implementados en `Git2QueryAdapter` (`merge_base` + `revwalk` exclusivo `base..head` + `diff_tree_to_tree` con resumen de archivos/líneas y `diff_excerpt` inteligente + escaneo de `.github/pull_request_template*.md` y `.gitlab/merge_request_templates/*.md`).
   - `ConfigStorePort` / `JsonConfigStore`: CRUD persistido de `custom_pr_templates` en `config.json`.
   - `PullRequestSlice` con validación de IDs reservados (`builtin-*`, `repo-*`) y test de integración real en `crates/infra-git/tests/integration.rs`.
