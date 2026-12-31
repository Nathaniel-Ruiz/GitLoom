---
id: CHANGE-040
timestamp: '2026-12-31T04:48:29.748Z'
taskId: TASK-034
specId: SPEC-008
authorBrain: developer
type: feat
summary: >-
  Construir PullRequestModal con ✨ IA Local, apertura nativa de PR en navegador
  y editor de plantillas PR en Configuración
files:
  - path: apps/desktop/src/features/pr/PrTemplatesManagerSection.tsx
    action: created
  - path: apps/desktop/src/features/pr/PullRequestModal.tsx
    action: created
  - path: apps/desktop/src/features/settings/SettingsModal.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src-tauri/src/lib.rs
    action: modified
---
Construido el Pull Request Composer (`PullRequestModal.tsx`) con comparación de ramas `head -> base` en tiempo real, selector de plantillas (estándar Feature/Fix/Hotfix/Update, detectadas del repo y custom), botón `✨ Rellenar con IA Local` (y selector rápido ES/EN), acciones de 1 clic para copiar título/Markdown o abrir URL de creación de PR/MR en el navegador mediante `open_external_url`, y la pestaña `Plantillas PR` (`PrTemplatesManagerSection.tsx`) dentro de `SettingsModal.tsx`.
