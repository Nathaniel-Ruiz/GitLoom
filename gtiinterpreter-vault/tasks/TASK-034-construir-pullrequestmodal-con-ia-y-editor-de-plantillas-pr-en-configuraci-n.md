---
id: TASK-034
title: Construir PullRequestModal con ✨ IA y editor de plantillas PR en Configuración
specId: SPEC-008
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-029
  - TASK-033
---
Construir el **Pull Request Composer (`PullRequestModal.tsx`)** y la gestión de plantillas personalizadas en `SettingsModal.tsx`:

1. Crear `apps/desktop/src/features/pr/PullRequestModal.tsx` accesible desde un botón **`PR`** en la barra superior de `App.tsx`:
   - Selectores `Source branch` (por defecto la rama actual) → `Target branch` (por defecto `GitPreferences.defaultBranchName` si existe en el repo), mostrando conteo de commits y archivos modificados.
   - Selector de plantilla (**Feature**, **Fix**, **Hotfix**, **Update / Refactor**, plantillas detectadas del repo o plantillas custom del usuario) que precarga la estructura al elegirla.
   - Botón **`✨ Fill with Local AI`** que invoca `ai_generate_pr_draft` (o abre el setup de IA si aún no se activó el modelo) y rellena título + Markdown editable.
   - Acciones de 1 clic: *Copy Title*, *Copy Markdown* y *Open New PR in Browser* (construyendo la URL de comparación de GitHub/GitLab/Bitbucket).
2. Agregar la sub-sección/pestaña **Plantillas PR** dentro del Módulo Central de Configuración (`SettingsModal.tsx`) para crear/editar/eliminar plantillas personalizadas.
