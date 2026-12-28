---
id: TASK-021
title: Construir selector de Perfil por repo y ProfilesModal en React
specId: SPEC-005
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies:
  - TASK-020
---
Construir la interfaz de **Perfiles Multi-Cuenta** en el frontend React:

1. Crear `apps/desktop/src/features/profiles/ProfilesModal.tsx` sobre `<dialog>` nativo para listar, crear, editar y eliminar perfiles (nombre, color, proveedor `GitHub`/`GitLab`/`Bitbucket`/`Custom`, `user.name`, `user.email`, modo de auth `System`/`SSH Key` con selector nativo de archivo/`HTTPS App Token` guardado en Keychain).
2. Agregar un selector/badge rápido del Perfil activo del repositorio en la barra superior de `App.tsx`, permitiendo cambiar o desvincular el perfil del repo abierto en 1 clic.
