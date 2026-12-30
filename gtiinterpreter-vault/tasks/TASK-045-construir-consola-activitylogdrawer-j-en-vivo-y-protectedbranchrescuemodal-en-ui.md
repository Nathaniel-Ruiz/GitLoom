---
id: TASK-045
title: >-
  Construir consola ActivityLogDrawer (⌘J) en vivo y ProtectedBranchRescueModal
  en UI
specId: SPEC-011
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-044
---
Construir la **Consola de Procesos en Vivo (`>_ Logs`)** y el **Modal de Rescate de Rama Protegida** en React (`SPEC-011`):

1. Crear `apps/desktop/src/features/logs/ActivityLogDrawer.tsx`:
   - Panel inferior colapsable y redimensionable (`>_ Procesos`, atajo global `⌘J` / `Ctrl+J`) suscrito en tiempo real al evento Tauri `process:log`.
   - Mostrar estado en vivo (`⏳ Corriendo...`), duración en `ms`, código de salida, filtros (`Todos`, `Git`, `API`, `IA`, `Errores`), detalle desplegable con `stdout`/`stderr` completos, botón `Copiar salida` y `Limpiar`.
   - Mostrar indicador en la barra superior/inferior cuando haya un proceso en ejecución o un error nuevo.
2. Crear `apps/desktop/src/features/branches/ProtectedBranchRescueModal.tsx` e integrarlo en `App.tsx` y `SettingsModal.tsx`:
   - Detectar automáticamente cuando `Push` falla por regla de rama protegida (`GH013`, `Changes must be made through a pull request`, `protected branch hook declined`) y ofrecer rescate en 1 clic (`Mover commits a nueva rama y hacer Push`).
   - Añadir el switch `Proteger rama principal localmente` en `SettingsModal.tsx` (*Git & Flujo*) con advertencia/opción rápida de crear rama al intentar commitear directo sobre la rama principal.
