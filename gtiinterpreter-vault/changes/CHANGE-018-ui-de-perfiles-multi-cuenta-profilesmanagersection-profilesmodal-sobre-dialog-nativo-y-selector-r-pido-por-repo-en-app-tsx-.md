---
id: CHANGE-018
timestamp: '2026-12-28T06:37:20.040Z'
taskId: TASK-021
specId: SPEC-005
authorBrain: developer
type: feat
summary: >-
  UI de Perfiles Multi-Cuenta (ProfilesManagerSection, ProfilesModal sobre
  <dialog> nativo y selector rápido por repo en App.tsx)
files:
  - path: apps/desktop/src/features/profiles/ProfilesManagerSection.tsx
    action: created
  - path: apps/desktop/src/features/profiles/ProfilesModal.tsx
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
---
Se implementó la interfaz de Perfiles Multi-Cuenta en React para SPEC-005:\n- `ProfilesManagerSection.tsx`: panel reutilizable de CRUD de `GitProfile` (etiqueta, swatches de color, proveedor `GitHub`/`GitLab`/`Bitbucket`/`Custom` con host opcional, identidad `user.name`/`user.email`, autenticación `System`/`SSH Private Key` con selector nativo Tauri/`HTTPS App Token` almacenado en el Keychain del sistema con indicador `Saved in OS Keychain ✓` y toggle accesible de visibilidad, además de vinculación/desvinculación rápida al repositorio activo).\n- `ProfilesModal.tsx`: modal nativo `<dialog>` sobre top-layer envolviendo `ProfilesManagerSection` (listo para reutilizar el mismo panel en `SettingsModal` de SPEC-007).\n- `App.tsx`: badge/selector rápido del perfil activo del repositorio en la barra superior (con menú en 1 clic para asignar perfil, desvincular a configuración Git por defecto o abrir `ProfilesModal`) y acceso directo a gestión de perfiles desde la pantalla de bienvenida.
