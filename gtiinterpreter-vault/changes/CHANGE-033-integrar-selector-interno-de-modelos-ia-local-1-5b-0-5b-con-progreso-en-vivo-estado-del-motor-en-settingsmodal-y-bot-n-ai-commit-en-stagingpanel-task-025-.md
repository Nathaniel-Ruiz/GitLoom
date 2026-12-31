---
id: CHANGE-033
timestamp: '2026-12-30T21:13:48.490Z'
taskId: TASK-025
specId: SPEC-006
authorBrain: developer
type: feat
summary: >-
  Integrar selector interno de modelos IA Local (1.5B/0.5B) con progreso en
  vivo, estado del motor en SettingsModal y botón ✨ AI Commit en StagingPanel
  (TASK-025)
files:
  - path: apps/desktop/src/features/ai/AiModelManagerSection.tsx
    action: created
  - path: apps/desktop/src/features/ai/AiSetupModal.tsx
    action: created
  - path: apps/desktop/src/features/staging/StagingPanel.tsx
    action: modified
  - path: apps/desktop/src/features/settings/SettingsModal.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/index.css
    action: modified
---
Construcción del asistente/selector interno de modelos de IA Local (`1.5B Recomendado` vs `0.5B Ultraligero`) con progreso en tiempo real y botón **`✨ AI Commit`** en `StagingPanel` (`SPEC-006` / `TASK-025`):

1. **`AiModelManagerSection.tsx` y `AiSetupModal.tsx` (`apps/desktop/src/features/ai/`):**
   - Selector de tarjetas de radio sincronizado con el backend (`ai_get_status`, `ai_set_tier`, `ai_download_setup`, `ai_stop_engine`) mostrando badges de estado real del motor (`Dormido · 0 MB RAM`, `Activo` con botón *Dormir ahora*, `Instalado` y `Descargando...`).
   - Barra de progreso nativa accesible `<progress className="ai-progress-bar">` conectada en vivo a `ai:download-progress` (indeterminada al conectar y determinista byte a byte con soporte `prefers-reduced-motion`).
   - Modal `<dialog>` nativo `AiSetupModal` con flujo de continuación en 1 clic (`Generar mensaje de commit ahora`) cuando se activa desde `StagingPanel`.
2. **Integración en `SettingsModal.tsx`, `StagingPanel.tsx`, `App.tsx` e `index.css`:**
   - Pestaña *IA Local* de `SettingsModal.tsx` conectada al gestor en vivo `AiModelManagerSection`.
   - Botón **`✨ AI Commit`** en el compositor de `StagingPanel.tsx` que abre `AiSetupModal` si el modelo aún no se ha descargado o despierta el sidecar bajo demanda para rellenar y enfocar el textarea con el mensaje Conventional Commit generado.
