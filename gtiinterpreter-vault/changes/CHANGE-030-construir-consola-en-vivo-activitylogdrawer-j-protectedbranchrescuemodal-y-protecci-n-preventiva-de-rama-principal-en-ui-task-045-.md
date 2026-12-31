---
id: CHANGE-030
timestamp: '2026-12-30T17:58:44.020Z'
taskId: TASK-045
specId: SPEC-011
authorBrain: developer
type: feat
summary: >-
  Construir consola en vivo ActivityLogDrawer (⌘J), ProtectedBranchRescueModal y
  protección preventiva de rama principal en UI (TASK-045)
files:
  - path: apps/desktop/src/features/logs/ActivityLogDrawer.tsx
    action: created
  - path: apps/desktop/src/features/branches/ProtectedBranchRescueModal.tsx
    action: created
  - path: apps/desktop/src/features/settings/SettingsModal.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/index.css
    action: modified
---
Construcción e integración en React de la **Consola de Procesos en Vivo (`>_ Procesos` / `⌘J`)** y del **Rescate de Rama Protegida** (`SPEC-011` / `TASK-045`):

1. **`ActivityLogDrawer.tsx` (`apps/desktop/src/features/logs/`):**
   - Barra de estado inferior siempre visible con vista previa del último proceso, spinner en tiempo real (`⏳`) cuando un comando está corriendo, contador de registros y badge de errores no leídos.
   - Cajón expandible y redimensionable verticalmente (`role="separator"`, persistido en `localStorage`) con filtros (`Todos`, `Git`, `API`, `IA Local`, `Errores`), filas nativas `<details>`/`<summary>` (auto-expandidas en errores) mostrando comando sanitizado, código de salida, duración en `ms`, bloques monoespaciados `stderr`/`stdout` y botones `Copiar salida`, `Copiar` y `Limpiar`.
2. **`ProtectedBranchRescueModal.tsx` (`apps/desktop/src/features/branches/`):**
   - `<dialog>` nativo que se abre automáticamente cuando `Push` detecta rechazo por rama protegida (`GH013` / PR requerido), sugiere un slug de rama derivado del último commit (`suggestBranchNameFromMessage`) y ejecuta el rescate completo en 1 clic (`git switch -c`, `git branch -f <rama> origin/<rama>` y `git push -u`).
3. **Integración en `App.tsx`, `SettingsModal.tsx` e `index.css`:**
   - Suscripción en vivo a `gitApi.onProcessLog`, atajo global `⌘J` / `Ctrl+J`, botón `Logs` en toolbar y acceso directo `Ver Logs` desde notificaciones de error.
   - Switch `<input type="checkbox" switch>` `Proteger rama principal localmente` en `SettingsModal.tsx` (*Git & Flujo*) y `<dialog>` preventivo al intentar commitear sobre `main`/`master` ofreciendo crear rama y commitear en 1 paso.
