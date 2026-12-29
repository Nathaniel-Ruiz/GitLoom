---
id: TASK-042
title: >-
  Construir PublishRepoModal (URL Manual / API), gestor de Remotes y acciones
  .gitignore + Purge History en UI
specId: SPEC-010
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-040
  - TASK-041
---
Construir la interfaz completa de Publicación Remota, Gestión de Remotes e Higiene `.gitignore` / Purga de Historial en React:

1. Crear `apps/desktop/src/features/remotes/PublishRepoModal.tsx` sobre `<dialog>` nativo con 2 modos claros:
   - **Conectar URL Existente (Caso Cliente / SSH):** seleccionar o pegar URL `git@...` o `https://...`, elegir nombre del remote (`origin` por defecto), perfil Git opcional y botón `Connect & Push Branch`.
   - **Crear Repo Nuevo (Caso Personal — API + Keychain):** elegir Perfil con token en Keychain (`GitHub`, `GitLab`/Self-Hosted, `Bitbucket`), nombre del repo, descripción, visibilidad (`Privado` / `Público`), protocolo del remote (`SSH` / `HTTPS`) y botón `Create Remote & Publish`.
   - Incluir también gestión rápida de remotes existentes (ver/editar URL/eliminar `origin`, `upstream`, etc.) accesible desde `Sidebar.tsx`.
2. Mostrar en la barra superior de `App.tsx` el botón destacado **`Publish`** cuando el repositorio aún no tenga `origin` configurado.
3. Agregar menú contextual en archivos de `StagingPanel.tsx`:
   - `Ignore file (.gitignore) & Stop Tracking`
   - `Ignore extension (*.ext) & Stop Tracking`
   - `Purge file from Git history...` → abre `PurgeHistoryModal.tsx` explicando que se purgará de commits locales conservando intacto el archivo local en disco.
