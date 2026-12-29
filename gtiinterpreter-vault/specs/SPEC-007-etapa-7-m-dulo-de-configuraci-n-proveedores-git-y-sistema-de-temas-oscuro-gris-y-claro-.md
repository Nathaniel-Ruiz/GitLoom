---
id: SPEC-007
title: >-
  Etapa 7 — Módulo de Configuración (Preferencias Git, Proveedores y 3 Temas:
  Oscuro, Gris y Claro)
status: completed
version: 1.1.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    GitLoom soporta 3 temas visuales completos mediante CSS Design Tokens en
    :root ([data-theme='dark' | 'gray' | 'light']): Tema Oscuro, Tema Gris
    (slate dimmed) y Tema Claro, adaptando color-scheme, scrollbars, paneles,
    grafo SVG, badges y visor de diffs con contraste legible.
  - >-
    Existe la configuración persistente GitPreferences (defaultBranchName,
    pullStrategy: merge | rebase | ffOnly, mergeStrategy: default | noFf |
    squash, autoSetUpstreamOnPush, autoStashOnPull, autoPruneOnFetch) aplicada
    realmente por GitCliCommandAdapter en init, fetch, pull, push, merge y
    rebase.
  - >-
    Existe un Módulo Central de Configuración accesible desde un botón de
    engrane en la barra superior y con el atajo ⌘, / Ctrl+, organizado en 4
    secciones (Apariencia, Git & Flujo, Proveedores Git & Perfiles, IA Local).
  - >-
    En Proveedores Git se pueden configurar proveedores (GitHub, GitLab,
    Bitbucket o Custom/Self-Hosted con host propio) asociados a los perfiles de
    autenticación e identidad local, y desde la pantalla inicial se puede
    inicializar un repositorio nuevo usando defaultBranchName.
  - >-
    La preferencia de tema persiste entre sesiones sin parpadeo inicial (FOUC) y
    todos los builds/tests pasan sin errores.
tags:
  - etapa-7
  - settings
  - git-preferences
  - rebase-merge
  - themes
  - light-dark-gray
  - git-providers
---
## Objetivo
Incorporar un **Módulo Central de Configuración (`⚙️` / `⌘,`)** en **GitLoom** que concentre:
1. **Apariencia:** Sistema de 3 Temas Visuales (**Oscuro**, **Gris** y **Claro**).
2. **Git & Flujo de Trabajo (`GitPreferences`):** rama principal por defecto (`main`/`master`/`develop`), estrategia de `pull` (`merge` vs `rebase` vs `ff-only`), estrategia de `merge` (`default`, `--no-ff`, `--squash`), acción `rebase` sobre ramas, auto-upstream en `push` (`-u origin HEAD`), `--autostash` y `--prune`.
3. **Proveedores Git & Perfiles:** `GitHub`, `GitLab`, `Bitbucket` o `Custom / Self-Hosted` + identidad local (`user.name`/`email`), SSH key y App Token en Keychain (`SPEC-005`).
4. **IA Local:** selector de modelo (`1.5B Recomendado` vs `0.5B Ultraligero`) y control del Sidecar (`SPEC-006`).

## Contratos de Dominio (`GitPreferences`)
- `default_branch_name: String` (default `"main"`, usado también en `init_repository`).
- `pull_strategy: PullStrategy` (`Merge` → `--no-rebase`, `Rebase` → `--rebase`, `FastForwardOnly` → `--ff-only`).
- `merge_strategy: MergeStrategy` (`Default`, `NoFastForward` → `--no-ff`, `Squash` → `--squash`).
- `auto_prune_on_fetch: bool` (default `true` → `--prune`).
- `auto_set_upstream_on_push: bool` (default `true` → `git push -u origin HEAD` cuando la rama local aún no tiene upstream).
- `auto_stash: bool` (default `true` → `--autostash` en `pull` y `rebase`).
