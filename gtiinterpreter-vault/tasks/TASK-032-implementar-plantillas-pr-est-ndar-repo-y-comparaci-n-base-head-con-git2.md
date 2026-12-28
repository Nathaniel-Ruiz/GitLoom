---
id: TASK-032
title: Implementar plantillas PR estándar/repo y comparación base..head con git2
specId: SPEC-008
assignedBrain: developer
status: pending
testCommand: cargo test --offline
dependencies:
  - TASK-031
---
Implementar el catálogo de plantillas de Pull Request y comparación de ramas en el backend Hexagonal:

1. En `crates/domain`, definir `PrChangeKind` (`Feature`, `Fix`, `Hotfix`, `Update`, `Custom`), `PrTemplate`, `BranchComparison` y las 4 plantillas estándar integradas (`builtin_pr_templates()`).
2. En `GitQueryPort` y `Git2QueryAdapter` (`crates/infra-git/src/query_git2.rs`), implementar:
   - `compare_branches(repo_path, base_ref, head_ref)`: lista los commits exclusivos de `head_ref` respecto al merge-base con `base_ref`, los archivos modificados (`path`, `status`, `additions`, `deletions`) y una muestra compacta del diff.
   - `discover_repo_pr_templates(repo_path)` y `remote_web_url(repo_path)`: detecta `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE/*.md` y `.gitlab/merge_request_templates/*.md`, además de normalizar la URL remota (`git@github.com:org/repo.git` → `https://github.com/org/repo`) para generar enlaces directos de creación de PR/MR.
3. En `ConfigStorePort` y `JsonConfigStore`, soportar CRUD de plantillas PR personalizadas del usuario, y crear `PullRequestSlice` en `crates/application/src/slices/pull_request.rs` + test de integración en `infra-git`.
