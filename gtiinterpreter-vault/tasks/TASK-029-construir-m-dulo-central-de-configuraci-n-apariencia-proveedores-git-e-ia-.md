---
id: TASK-029
title: >-
  Construir Módulo Central de Configuración (Apariencia, Git & Flujo,
  Proveedores Git e IA)
specId: SPEC-007
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-020
  - TASK-028
  - TASK-031
---
Construir el **Módulo Central de Configuración (`SettingsModal.tsx`)** accesible desde el botón de engrane `⚙️` en la barra superior (y desde la pantalla de bienvenida) o con el atajo global `⌘,` / `Ctrl+,`:

1. Crear `apps/desktop/src/features/settings/SettingsModal.tsx` sobre `<dialog>` nativo amplio con navegación lateral de 4 secciones:
   - **Apariencia:** selector visual interactivo para **Tema Oscuro**, **Tema Gris** y **Tema Claro**.
   - **Git & Flujo:** formulario conectado a `GitPreferences` (`TASK-031`) para configurar nombre de la rama principal por defecto (`main`/`master`/`develop`/custom), estrategia de `Pull` (*Merge* / *Rebase* / *Fast-Forward Only*), preferencia de `Merge` (*Default* / *No-FF* / *Squash*) y toggles de *Auto-set upstream en Push*, *Auto-stash en Pull/Rebase* y *Auto-prune en Fetch*.
   - **Proveedores Git & Perfiles:** configurar proveedores (`GitHub`, `GitLab`, `Bitbucket` o `Custom / Self-Hosted` con host propio) vinculados con la gestión de perfiles de `SPEC-005` (`user.name`, `user.email`, llave SSH o App Token en Keychain).
   - **IA Local:** pestaña integrada para seleccionar modelo (`1.5B Ligero Recomendado` vs `0.5B Ultraligero`) y estado del motor Sidecar (`SPEC-006`).
2. Agregar opción **Rebase current branch onto...** en el menú contextual de ramas y botón **Init New Repository** en la pantalla inicial (usando `defaultBranchName`).
