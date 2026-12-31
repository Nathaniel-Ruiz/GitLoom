---
id: SPEC-008
title: >-
  Etapa 8 — Plantillas de Pull Request (Feature, Fix, Hotfix, Update) con
  Asistencia de IA Local
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    GitLoom incluye plantillas estándar de Pull Request para Feature, Fix,
    Hotfix y Update/Refactor, permite guardar plantillas personalizadas en
    Configuración y detecta automáticamente plantillas del repositorio
    (.github/pull_request_template.md y .gitlab/merge_request_templates/).
  - >-
    GitQueryPort calcula la comparación entre dos ramas (base..head: commits
    exclusivos, archivos modificados y resumen de líneas +/-) usando git2.
  - >-
    AiAssistantPort soporta generate_pr_description para rellenar las secciones
    Markdown de la plantilla elegida con título y cuerpo recomendados usando el
    Sidecar local (1.5B / 0.5B).
  - >-
    La UI ofrece un Pull Request Composer donde elegir ramas (origen ->
    destino), estándar/plantilla, generar borrador con ✨ IA, editar el Markdown
    resultante, copiarlo en 1 clic o abrir la URL de creación de PR/MR del
    proveedor configurado.
  - >-
    Todos los tests unitarios/integración y el build del frontend pasan sin
    errores.
tags:
  - etapa-8
  - pull-request
  - templates
  - local-ai
  - workflow
---
## Objetivo
Facilitar la redacción estandarizada de **Pull Requests / Merge Requests** desde **GitLoom** combinando plantillas de desarrollo (**Feature**, **Fix**, **Hotfix**, **Update/Refactor**, plantillas custom y plantillas propias del repositorio) con redacción asistida por el **Sidecar de IA Local (`SPEC-006`)**.

## Arquitectura Hexagonal
- **Dominio (`crates/domain`):**
  - `PrChangeKind` (`Feature`, `Fix`, `Hotfix`, `Update`, `Custom`), `PrTemplate` (`id`, `name`, `kind`, `body_markdown`, `is_builtin`, `source`: `Builtin` | `User` | `Repository`), `BranchComparison` (`base_branch`, `head_branch`, `commits`, `files_summary`, `total_additions`, `total_deletions`) y `GeneratedPrDraft` (`title`, `body_markdown`).
- **Puertos (`crates/application`):**
  - `GitQueryPort`: `compare_branches(repo_path, base, head)` y `discover_repo_pr_templates(repo_path)`.
  - `ConfigStorePort`: `list_custom_pr_templates`, `save_custom_pr_template`, `delete_custom_pr_template`.
  - `AiAssistantPort`: `generate_pr_draft(template, comparison)`.
- **UI (`apps/desktop/src/features/pr/` y `settings/`):**
  - Botón **`PR`** en la barra superior que abre `PullRequestModal.tsx` (`head → base`, selector de plantilla, vista de commits incluidos, botón **`✨ Fill Template with AI`**, editor Markdown, botón *Copy Title & Body* y botón *Open in GitHub/GitLab/Bitbucket*).
  - Sección de edición de plantillas personalizadas dentro de `SettingsModal.tsx` (`SPEC-007`).
