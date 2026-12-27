# 🏛️ Anvil Vault — Dashboard y Mapa de Navegación

Bienvenido al espacio de trabajo central de **Anvil v2**. Este documento actúa como índice general, matriz de trazabilidad y tablero visual de progreso.

> **Progreso:** `15 / 18 tareas` (83%) · **En curso:** `0` · **Pendientes:** `3` · **Specs:** `3 completadas · 1 aprobadas · 0 draft` · **Último cambio:** `CHANGE-015`

---

## 📌 1. Tablero Kanban de Tareas

### 🚧 En Progreso (0)
- *(Sin tareas en progreso)*

### 📥 Pendiente / Backlog (3)
- [**TASK-012**](tasks/TASK-012-compilar-gitloom-app-dmg-en-macos-y-documentar-instalaci-n-local.md) — Compilar GitLoom.app/.dmg en macOS y documentar instalación local (`SPEC-004` · `🧠 qa`)
- [**TASK-013**](tasks/TASK-013-endurecimiento-multiplataforma-windows-linux-y-github-actions-de-release.md) — Endurecimiento multiplataforma (Windows/Linux) y GitHub Actions de release (`SPEC-004` · `🧠 developer`)
- [**TASK-017**](tasks/TASK-017-documentar-cierre-de-etapa-4-y-auditor-a-final-del-proyecto-gitloom.md) — Documentar cierre de Etapa 4 y auditoría final del proyecto GitLoom (`SPEC-004` · `🧠 documenter`)

### ✅ Completadas (15)
- [**TASK-001**](tasks/TASK-001-extender-motor-de-grafos-en-domain-con-hasincoming-y-tests.md) — Extender motor de grafos en domain con hasIncoming y tests (`SPEC-001` · `🧠 developer`)
- [**TASK-002**](tasks/TASK-002-redise-ar-commitgraphview-estilo-gitkraken-refs-avatares-y-codos-90-.md) — Rediseñar CommitGraphView estilo GitKraken (refs, avatares y codos 90°) (`SPEC-001` · `🧠 developer`)
- [**TASK-003**](tasks/TASK-003-agregar-virtual-scrolling-y-scroll-horizontal-al-grafo-de-commits.md) — Agregar virtual scrolling y scroll horizontal al grafo de commits (`SPEC-001` · `🧠 developer`)
- [**TASK-004**](tasks/TASK-004-implementar-cqrs-backend-para-merge-cherry-pick-y-reset.md) — Implementar CQRS backend para merge, cherry-pick y reset (`SPEC-002` · `🧠 developer`)
- [**TASK-005**](tasks/TASK-005-implementar-vertical-slice-completo-de-stash-backend-y-sidebar-.md) — Implementar vertical slice completo de Stash (backend y Sidebar) (`SPEC-002` · `🧠 developer`)
- [**TASK-006**](tasks/TASK-006-crear-men-contextual-en-commits-y-ramas-checkout-merge-cherry-pick-.md) — Crear menú contextual en commits y ramas (Checkout, Merge, Cherry-pick) (`SPEC-002` · `🧠 developer`)
- [**TASK-007**](tasks/TASK-007-implementar-amend-commit-y-stage-unstage-granular-por-hunk.md) — Implementar Amend commit y stage/unstage granular por hunk (`SPEC-002` · `🧠 developer`)
- [**TASK-008**](tasks/TASK-008-implementar-file-watcher-con-notify-y-auto-refresco-por-evento-tauri.md) — Implementar File Watcher con notify y auto-refresco por evento Tauri (`SPEC-003` · `🧠 developer`)
- [**TASK-009**](tasks/TASK-009-hacer-paneles-redimensionables-y-agregar-atajos-de-teclado-globales.md) — Hacer paneles redimensionables y agregar atajos de teclado globales (`SPEC-003` · `🧠 developer`)
- [**TASK-010**](tasks/TASK-010-agregar-vista-side-by-side-y-resaltado-de-sintaxis-ligero-en-diffviewer.md) — Agregar Diff colapsable, vista Side-by-Side y resaltado de sintaxis en DiffViewer (`SPEC-003` · `🧠 developer`)
- [**TASK-011**](tasks/TASK-011-configurar-perfil-release-en-cargo-toml-y-optimizar-asset-del-logo-web.md) — Configurar perfil release en Cargo.toml y optimizar asset del logo web (`SPEC-004` · `🧠 developer`)
- [**TASK-014**](tasks/TASK-014-documentar-cierre-de-etapa-1-y-control-del-proyecto-grafo-.md) — Documentar cierre de Etapa 1 y control del proyecto (Grafo) (`SPEC-001` · `🧠 documenter`)
- [**TASK-015**](tasks/TASK-015-documentar-cierre-de-etapa-2-y-control-del-proyecto-operaciones-git-.md) — Documentar cierre de Etapa 2 y control del proyecto (Operaciones Git) (`SPEC-002` · `🧠 documenter`)
- [**TASK-016**](tasks/TASK-016-documentar-cierre-de-etapa-3-y-control-del-proyecto-watcher-y-ux-.md) — Documentar cierre de Etapa 3 y control del proyecto (Watcher y UX) (`SPEC-003` · `🧠 documenter`)
- [**TASK-018**](tasks/TASK-018-corregir-persistencia-de-clic-derecho-en-macos-y-flujo-inteligente-stash-switch.md) — Corregir persistencia de clic derecho en macOS y flujo inteligente Stash & Switch (`SPEC-002` · `🧠 developer`)

---

## 📐 2. Índice de Especificaciones Técnicas (`specs/`)

| ID | Título | Estado | Cerebro | Dependencias | Tareas Asociadas |
| :--- | :--- | :---: | :---: | :---: | :--- |
| [**SPEC-001**](specs/SPEC-001-etapa-1-grafo-de-commits-estilo-gitkraken.md) | Etapa 1 — Grafo de Commits estilo GitKraken | ✅ `completed` | `architect` | — | `TASK-001`, `TASK-002`, `TASK-003`, `TASK-014` |
| [**SPEC-002**](specs/SPEC-002-etapa-2-operaciones-diarias-completas-merge-stash-context-menu-y-hunks-.md) | Etapa 2 — Operaciones Diarias Completas (Merge, Stash, Context Menu y Hunks) | ✅ `completed` | `architect` | — | `TASK-004`, `TASK-005`, `TASK-006`, `TASK-007`, `TASK-015`, `TASK-018` |
| [**SPEC-003**](specs/SPEC-003-etapa-3-file-watcher-autom-tico-layout-redimensionable-y-diff-avanzado.md) | Etapa 3 — File Watcher Automático, Layout Redimensionable y Diff Avanzado | ✅ `completed` | `architect` | — | `TASK-008`, `TASK-009`, `TASK-010`, `TASK-016` |
| [**SPEC-004**](specs/SPEC-004-etapa-4-empaquetado-y-distribuci-n-personal-en-macos.md) | Etapa 4 — Empaquetado y Distribución Multiplataforma (macOS, Windows y Linux) | 📋 `approved` | `architect` | — | `TASK-011`, `TASK-012`, `TASK-013`, `TASK-017` |

---

## 🧠 3. Cerebros y Roles (`brains/`)

- [**Software Architect (`architect.md`)**](brains/architect.md): Diseño de arquitectura, límites de dominio y especificaciones técnicas.
- [**Full-Stack TypeScript Engineer (`developer.md`)**](brains/developer.md): Implementación de componentes en TypeScript estricto con arquitectura hexagonal.
- [**Technical Writer & Knowledge Documenter (`documenter.md`)**](brains/documenter.md): Redacción de especificaciones, contratos de APIs, ingeniería inversa de código existente y gobernanza del vault.
- [**Quality Assurance Engineer (`qa.md`)**](brains/qa.md): Validación de criterios de aceptación y ejecución de pruebas en bucle cerrado.
- [**Senior Code Reviewer & Clean Code Gatekeeper (`reviewer.md`)**](brains/reviewer.md): Auditoría de Clean Code, principios SOLID, tipado estricto, límites de Arquitectura Hexagonal y estándares de legibilidad.

---

## 📋 4. Matriz de Trazabilidad y Tareas (`tasks/`)

| Tarea | Título | Spec Base | Cerebro | Estado | Test Command |
| :--- | :--- | :---: | :---: | :---: | :--- |
| [**TASK-012**](tasks/TASK-012-compilar-gitloom-app-dmg-en-macos-y-documentar-instalaci-n-local.md) | Compilar GitLoom.app/.dmg en macOS y documentar instalación local | `SPEC-004` | `qa` | 📥 `pending` | `pnpm --dir apps/desktop tauri build` |
| [**TASK-013**](tasks/TASK-013-endurecimiento-multiplataforma-windows-linux-y-github-actions-de-release.md) | Endurecimiento multiplataforma (Windows/Linux) y GitHub Actions de release | `SPEC-004` | `developer` | 📥 `pending` | `cargo test --offline && pnpm --dir apps/desktop build` |
| [**TASK-017**](tasks/TASK-017-documentar-cierre-de-etapa-4-y-auditor-a-final-del-proyecto-gitloom.md) | Documentar cierre de Etapa 4 y auditoría final del proyecto GitLoom | `SPEC-004` | `documenter` | 📥 `pending` | `cargo test --offline && pnpm --dir apps/desktop build` |

### ✅ Tareas Completadas (15)

| Tarea | Título | Spec Base | Cerebro | Estado | Test Command |
| :--- | :--- | :---: | :---: | :---: | :--- |
| [**TASK-001**](tasks/TASK-001-extender-motor-de-grafos-en-domain-con-hasincoming-y-tests.md) | Extender motor de grafos en domain con hasIncoming y tests | `SPEC-001` | `developer` | ✅ `completed` | `cargo test --offline -p domain` |
| [**TASK-002**](tasks/TASK-002-redise-ar-commitgraphview-estilo-gitkraken-refs-avatares-y-codos-90-.md) | Rediseñar CommitGraphView estilo GitKraken (refs, avatares y codos 90°) | `SPEC-001` | `developer` | ✅ `completed` | `pnpm --dir apps/desktop build` |
| [**TASK-003**](tasks/TASK-003-agregar-virtual-scrolling-y-scroll-horizontal-al-grafo-de-commits.md) | Agregar virtual scrolling y scroll horizontal al grafo de commits | `SPEC-001` | `developer` | ✅ `passed` | `pnpm --dir apps/desktop build` |
| [**TASK-004**](tasks/TASK-004-implementar-cqrs-backend-para-merge-cherry-pick-y-reset.md) | Implementar CQRS backend para merge, cherry-pick y reset | `SPEC-002` | `developer` | ✅ `passed` | `cargo test --offline -p infra-git` |
| [**TASK-005**](tasks/TASK-005-implementar-vertical-slice-completo-de-stash-backend-y-sidebar-.md) | Implementar vertical slice completo de Stash (backend y Sidebar) | `SPEC-002` | `developer` | ✅ `passed` | `cargo test --offline && pnpm --dir apps/desktop build` |
| [**TASK-006**](tasks/TASK-006-crear-men-contextual-en-commits-y-ramas-checkout-merge-cherry-pick-.md) | Crear menú contextual en commits y ramas (Checkout, Merge, Cherry-pick) | `SPEC-002` | `developer` | ✅ `passed` | `pnpm --dir apps/desktop build` |
| [**TASK-007**](tasks/TASK-007-implementar-amend-commit-y-stage-unstage-granular-por-hunk.md) | Implementar Amend commit y stage/unstage granular por hunk | `SPEC-002` | `developer` | ✅ `passed` | `cargo test --offline -p infra-git && pnpm --dir apps/desktop build` |
| [**TASK-008**](tasks/TASK-008-implementar-file-watcher-con-notify-y-auto-refresco-por-evento-tauri.md) | Implementar File Watcher con notify y auto-refresco por evento Tauri | `SPEC-003` | `developer` | ✅ `passed` | `cargo check --offline && pnpm --dir apps/desktop build` |
| [**TASK-009**](tasks/TASK-009-hacer-paneles-redimensionables-y-agregar-atajos-de-teclado-globales.md) | Hacer paneles redimensionables y agregar atajos de teclado globales | `SPEC-003` | `developer` | ✅ `passed` | `pnpm --dir apps/desktop build` |
| [**TASK-010**](tasks/TASK-010-agregar-vista-side-by-side-y-resaltado-de-sintaxis-ligero-en-diffviewer.md) | Agregar Diff colapsable, vista Side-by-Side y resaltado de sintaxis en DiffViewer | `SPEC-003` | `developer` | ✅ `passed` | `pnpm --dir apps/desktop build` |
| [**TASK-011**](tasks/TASK-011-configurar-perfil-release-en-cargo-toml-y-optimizar-asset-del-logo-web.md) | Configurar perfil release en Cargo.toml y optimizar asset del logo web | `SPEC-004` | `developer` | ✅ `passed` | `cargo test --offline && pnpm --dir apps/desktop build` |
| [**TASK-014**](tasks/TASK-014-documentar-cierre-de-etapa-1-y-control-del-proyecto-grafo-.md) | Documentar cierre de Etapa 1 y control del proyecto (Grafo) | `SPEC-001` | `documenter` | ✅ `passed` | `cargo test --offline -p domain && pnpm --dir apps/desktop build` |
| [**TASK-015**](tasks/TASK-015-documentar-cierre-de-etapa-2-y-control-del-proyecto-operaciones-git-.md) | Documentar cierre de Etapa 2 y control del proyecto (Operaciones Git) | `SPEC-002` | `documenter` | ✅ `passed` | `cargo test --offline && pnpm --dir apps/desktop build` |
| [**TASK-016**](tasks/TASK-016-documentar-cierre-de-etapa-3-y-control-del-proyecto-watcher-y-ux-.md) | Documentar cierre de Etapa 3 y control del proyecto (Watcher y UX) | `SPEC-003` | `documenter` | ✅ `passed` | `cargo test --offline && pnpm --dir apps/desktop build` |
| [**TASK-018**](tasks/TASK-018-corregir-persistencia-de-clic-derecho-en-macos-y-flujo-inteligente-stash-switch.md) | Corregir persistencia de clic derecho en macOS y flujo inteligente Stash & Switch | `SPEC-002` | `developer` | ✅ `passed` | `cargo test --offline && pnpm --dir apps/desktop build` |

---

## 📝 5. Historial de Cambios Auditados (`changes/`)

### 🆕 Cambios Recientes (5)
- [**CHANGE-015**](changes/CHANGE-015-configurar-perfil-profile-release-en-cargo-toml-y-reducir-asset-web-del-logo-en-93-task-011-.md): Configurar perfil [profile.release] en Cargo.toml y reducir asset web del logo en 93% (TASK-011)
- [**CHANGE-014**](changes/CHANGE-014-documentar-cierre-de-etapa-3-watcher-paneles-atajos-y-diff-avanzado-y-cerrar-spec-003-task-016-.md): Documentar cierre de Etapa 3 (Watcher, Paneles, Atajos y Diff Avanzado) y cerrar SPEC-003 (TASK-016)
- [**CHANGE-013**](changes/CHANGE-013-agregar-archivos-colapsables-vista-side-by-side-y-resaltado-de-sintaxis-ligero-en-diffviewer-task-010-.md): Agregar archivos colapsables, vista Side-by-Side y resaltado de sintaxis ligero en DiffViewer (TASK-010)
- [**CHANGE-012**](changes/CHANGE-012-hacer-redimensionables-los-3-paneles-con-persistencia-y-agregar-atajos-de-teclado-globales-task-009-.md): Hacer redimensionables los 3 paneles con persistencia y agregar atajos de teclado globales (TASK-009)
- [**CHANGE-011**](changes/CHANGE-011-implementar-file-watcher-event-driven-con-notify-y-auto-refresco-por-evento-tauri-repo-changed-task-008-.md): Implementar File Watcher Event-Driven con notify y auto-refresco por evento Tauri repo:changed (TASK-008)

### 📦 Historial Anterior (10 cambios)
- [**CHANGE-010**](changes/CHANGE-010-documentar-cierre-de-etapa-2-operaciones-git-y-auditar-trazabilidad-de-spec-002-task-015-.md): Documentar cierre de Etapa 2 (Operaciones Git) y auditar trazabilidad de SPEC-002 (TASK-015)
- [**CHANGE-009**](changes/CHANGE-009-implementar-amend-del-ltimo-commit-y-stage-unstage-granular-por-hunk-en-backend-y-ui-task-007-.md): Implementar Amend del último commit y stage/unstage granular por hunk en backend y UI (TASK-007)
- [**CHANGE-008**](changes/CHANGE-008-corregir-persistencia-de-clic-derecho-en-macos-modal-inteligente-stash-switch-y-checkout-de-ramas-remotas-task-018-.md): Corregir persistencia de clic derecho en macOS, modal inteligente Stash & Switch y checkout de ramas remotas (TASK-018)
- [**CHANGE-007**](changes/CHANGE-007-crear-men-contextual-en-commits-y-ramas-para-checkout-crear-rama-aqu-merge-cherry-pick-y-reset-task-006-.md): Crear menú contextual en commits y ramas para Checkout, Crear rama aquí, Merge, Cherry-pick y Reset (TASK-006)
- [**CHANGE-006**](changes/CHANGE-006-implementar-vertical-slice-completo-de-stash-backend-git2-cli-tauri-ipc-sidebar-y-modales-task-005-.md): Implementar vertical slice completo de Stash: backend git2/CLI, Tauri IPC, Sidebar y modales (TASK-005)
- [**CHANGE-005**](changes/CHANGE-005-implementar-cqrs-backend-tauri-ipc-y-tests-de-integraci-n-para-merge-cherry-pick-y-reset-task-004-.md): Implementar CQRS backend, Tauri IPC y tests de integración para merge, cherry-pick y reset (TASK-004)
- [**CHANGE-004**](changes/CHANGE-004-documentar-cierre-de-etapa-1-grafo-estilo-gitkraken-y-auditar-trazabilidad-de-spec-001-task-014-.md): Documentar cierre de Etapa 1 (Grafo estilo GitKraken) y auditar trazabilidad de SPEC-001 (TASK-014)
- [**CHANGE-003**](changes/CHANGE-003-agregar-virtual-scrolling-vertical-y-scroll-horizontal-independiente-al-grafo-de-commits-task-003-.md): Agregar virtual scrolling vertical y scroll horizontal independiente al grafo de commits (TASK-003)
- [**CHANGE-002**](changes/CHANGE-002-redise-ar-commitgraphview-estilo-gitkraken-con-columna-de-refs-hasincoming-avatares-y-codos-90-task-002-.md): Rediseñar CommitGraphView estilo GitKraken con columna de refs, hasIncoming, avatares y codos 90° (TASK-002)
- [**CHANGE-001**](changes/CHANGE-001-extender-motor-de-grafos-en-domain-con-hasincoming-y-tests-unitarios-task-001-.md): Extender motor de grafos en domain con hasIncoming y tests unitarios (TASK-001)
