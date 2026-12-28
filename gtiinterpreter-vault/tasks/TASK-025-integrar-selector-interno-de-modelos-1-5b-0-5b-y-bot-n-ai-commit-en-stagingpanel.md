---
id: TASK-025
title: >-
  Integrar selector interno de modelos (1.5B/0.5B) y botón ✨ AI Commit en
  StagingPanel
specId: SPEC-006
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-024
---
Construir el asistente interno de IA Local y el botón `✨ AI Commit` en React:

1. Crear `apps/desktop/src/features/ai/AiSetupModal.tsx` sobre `<dialog>` nativo permitiendo:
   - Elegir entre **Ligero 1.5B (Recomendado · ~980 MB)** y **Ultraligero 0.5B (~390 MB)** con explicación clara de peso y RAM temporal.
   - Descargar/activar internamente en 1 clic con barra de progreso en vivo (`ai:download-progress`) y ver el estado del motor (`Dormido · 0 MB RAM` vs `Activo` con botón *Sleep now*).
2. Agregar el botón `✨ AI Commit` en `apps/desktop/src/features/staging/StagingPanel.tsx`: si el modelo aún no está descargado abre `AiSetupModal`; si ya está listo genera el mensaje Conventional Commit a partir del diff staged y lo coloca en el textarea listo para revisar/confirmar.
