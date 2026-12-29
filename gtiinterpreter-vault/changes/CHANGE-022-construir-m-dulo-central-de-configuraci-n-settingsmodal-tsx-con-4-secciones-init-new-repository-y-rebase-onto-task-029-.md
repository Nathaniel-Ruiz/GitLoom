---
id: CHANGE-022
timestamp: '2026-12-29T02:50:05.489Z'
taskId: TASK-029
specId: SPEC-007
authorBrain: developer
type: feat
summary: >-
  Construir Módulo Central de Configuración (SettingsModal.tsx con 4 secciones,
  ⌘,, Init New Repository y Rebase onto...) (TASK-029)
files:
  - path: apps/desktop/src/features/settings/SettingsModal.tsx
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se construyó el Módulo Central de Configuración (`SettingsModal.tsx`) y sus integraciones en `App.tsx` (`SPEC-007`):\n- `apps/desktop/src/features/settings/SettingsModal.tsx`: modal nativo `<dialog>` sobre top-layer con navegación lateral accesible (`role="tablist"` con navegación por flechas y borde lateral indicador) dividida en 4 secciones:\n  1. **Apariencia:** tarjetas interactivas con mini-previsualización para **Tema Oscuro**, **Tema Gris** y **Tema Claro**.\n  2. **Git & Flujo:** formulario conectado a `GitPreferences` (presets y campo para `defaultBranchName`, estrategia de `Pull` Merge/Rebase/FF-Only, estrategia de `Merge` Default/No-FF/Squash, y switches nativos para Auto-upstream en Push, `--autostash` y `--prune`).\n  3. **Proveedores & Perfiles:** incrustación directa de `ProfilesManagerSection` para gestionar `GitHub`, `GitLab`, `Bitbucket` o `Custom / Self-Hosted`, llaves SSH y tokens en Keychain.\n  4. **IA Local:** selector de nivel preferido (`1.5B Ligero Recomendado` vs `0.5B Ultraligero`) e información del motor Sidecar On-Demand.\n- `apps/desktop/src/App.tsx`: botón de engrane `⚙️` y atajo global `⌘,` / `Ctrl+,` (activo tanto en bienvenida como en el workspace), botón y modal **Init New Repository** prellenado con `defaultBranchName` (con opción de vincular perfil Git desde el arranque) y acción **Rebase onto...** en el menú contextual de ramas.
