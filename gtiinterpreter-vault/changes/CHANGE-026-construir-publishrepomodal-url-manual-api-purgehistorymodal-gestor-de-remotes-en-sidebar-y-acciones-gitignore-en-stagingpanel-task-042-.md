---
id: CHANGE-026
timestamp: '2026-12-29T03:37:51.598Z'
taskId: TASK-042
specId: SPEC-010
authorBrain: developer
type: feat
summary: >-
  Construir PublishRepoModal (URL Manual / API), PurgeHistoryModal, gestor de
  Remotes en Sidebar y acciones .gitignore en StagingPanel (TASK-042)
files:
  - path: apps/desktop/src/features/remotes/PublishRepoModal.tsx
    action: created
  - path: apps/desktop/src/features/remotes/PurgeHistoryModal.tsx
    action: created
  - path: apps/desktop/src/features/sidebar/Sidebar.tsx
    action: modified
  - path: apps/desktop/src/features/staging/StagingPanel.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se construyó la interfaz completa de Publicación Remota, Gestión de Remotes e Higiene `.gitignore` / Purga de Historial (`SPEC-010`):\n- `apps/desktop/src/features/remotes/PublishRepoModal.tsx`: modal nativo `<dialog>` con 3 pestañas accesibles:\n  1. **Conectar URL (Cliente / Manual):** vincula una URL `SSH` o `HTTPS` entregada posteriormente por un cliente, permite asignar el perfil Git del repositorio y publica la rama activa con `-u` en un paso.\n  2. **Crear Repo Nuevo (API 1-Clic):** crea repositorios privados o públicos en GitHub, GitLab (Cloud o Self-Hosted) o Bitbucket usando el token almacenado en el Keychain del perfil (con opción de pegar/guardar el token en Keychain desde el mismo modal si el perfil usa llave SSH), configura `origin` por `SSH` o `HTTPS` y empuja la rama activa.\n  3. **Remotes Configurados:** listar, editar URL (`set_remote_url`), eliminar (`remove_remote`) y añadir remotes adicionales (`upstream`, etc.).\n- `apps/desktop/src/features/remotes/PurgeHistoryModal.tsx`: modal seguro `<dialog>` para purgar archivos/secretos (ej. `.env`) de todos los commits locales conservando intacto el archivo local en disco y agregándolo a `.gitignore`.\n- `Sidebar.tsx`, `StagingPanel.tsx` y `App.tsx`: botón destacado **Publish** en toolbar cuando no existe `origin`, sección interactiva de Remotes en `Sidebar`, botón rápido `Purge history` y menú contextual por archivo en `StagingPanel` (`Ignore file`, `Ignore extension (*.ext)` y `Purge file from Git history...`).
