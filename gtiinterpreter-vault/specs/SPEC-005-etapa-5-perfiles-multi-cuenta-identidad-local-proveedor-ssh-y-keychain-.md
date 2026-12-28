---
id: SPEC-005
title: 'Etapa 5 — Perfiles Multi-Cuenta (Identidad Local, Proveedor, SSH y Keychain)'
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    Existe la entidad GitProfile en domain con soporte de identidad local
    (gitName, gitEmail), proveedor (GitHub, GitLab, Bitbucket, Custom) y modo de
    autenticación (System, SshKey, HttpsToken).
  - >-
    Los tokens HTTPS nunca se escriben en texto plano en config.json; se
    almacenan en el llavero nativo del sistema operativo mediante
    SecretStorePort (crate keyring).
  - >-
    GitCliCommandAdapter aplica automáticamente la identidad del perfil
    vinculado al repositorio en commit/amend y configura GIT_SSH_COMMAND o un
    helper GIT_ASKPASS efímero en fetch/pull/push.
  - >-
    La barra superior muestra el perfil activo del repositorio actual y permite
    crear, editar, eliminar y vincular perfiles desde un modal nativo <dialog>.
  - >-
    Todos los tests unitarios/integración y el build del frontend pasan sin
    errores.
tags:
  - etapa-5
  - profiles
  - auth
  - ssh
  - keychain
---
## Objetivo
Permitir gestionar múltiples identidades y cuentas Git (**Personal**, **Trabajo**, **Clientes**) dentro de **GitLoom**, vinculando cada repositorio local a un perfil para evitar errores de correo en commits o fallos de autenticación SSH/HTTPS.

## Arquitectura Hexagonal & Seguridad
- **Dominio (`crates/domain`):** `GitProfile`, `GitProvider` (`GitHub`, `GitLab`, `Bitbucket`, `Custom`), `ProfileAuthMode` (`System`, `SshKey { key_path }`, `HttpsToken { username }`).
- **Puertos (`crates/application/src/ports.rs`):**
  - Extender `ConfigStorePort` para CRUD de perfiles y mapa `repo_path -> profile_id`.
  - Nuevo `SecretStorePort` (`set_secret`, `get_secret`, `delete_secret`) implementado en `crates/infra-storage` con `keyring` (macOS Keychain, Windows Credential Manager, Linux Secret Service).
- **Inyección en Git CLI (`crates/infra-git`):**
  - Contexto de ejecución opcional `GitAuthContext` resuelto por `ProfilesSlice`:
    - `commit` / `commit_amend`: inyecta `-c user.name=... -c user.email=...` (y opción de sincronizar `git config --local`).
    - `SshKey`: variable de entorno `GIT_SSH_COMMAND="ssh -i \"<path>\" -o IdentitiesOnly=yes"`.
    - `HttpsToken`: script temporal `GIT_ASKPASS` de un solo uso eliminado inmediatamente al finalizar `fetch`/`pull`/`push`.
- **UI (`apps/desktop/src/features/profiles/`):**
  - Selector rápido de perfil en la barra superior de `App.tsx` + modal `<dialog>` para administrar perfiles, elegir llave privada SSH y guardar tokens en Keychain.
