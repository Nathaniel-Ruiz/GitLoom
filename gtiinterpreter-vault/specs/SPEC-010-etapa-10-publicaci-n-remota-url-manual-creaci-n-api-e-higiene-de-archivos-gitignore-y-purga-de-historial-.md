---
id: SPEC-010
title: >-
  Etapa 10 — Publicación Remota (URL Manual / Creación API) e Higiene de
  Archivos (.gitignore y Purga de Historial)
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies:
  - SPEC-005
  - SPEC-007
acceptanceCriteria:
  - >-
    GitLoom permite listar, agregar, editar y eliminar remotes (origin,
    upstream) desde la UI y conectar una URL remota existente entregada
    posteriormente por un cliente, ejecutando git push -u origin HEAD en un
    paso.
  - >-
    Cuando un repositorio local no tiene origin configurado, la barra superior
    muestra la acción Publish Repository con dos modos: Conectar URL Manual
    (SSH/HTTPS) y Crear Repositorio Remoto Automático vía API (GitHub,
    GitLab/Self-Hosted y Bitbucket) usando el App Token almacenado en el
    Keychain del perfil.
  - >-
    En StagingPanel se puede hacer clic derecho sobre cualquier archivo para
    agregarlo (o su extensión) a .gitignore y ejecutar git rm --cached
    --ignore-unmatch sin borrar el archivo local del disco.
  - >-
    Existe una herramienta segura Purge File from History en la UI que respalda
    el archivo local en memoria, lo elimina de todos los commits locales
    (limpiando refs/original), lo agrega a .gitignore y restaura la copia local
    en disco.
  - >-
    Todos los tests unitarios/integración de Rust y el build de TypeScript/Vite
    pasan sin errores.
tags:
  - etapa-10
  - remotes
  - publish
  - gitignore
  - history-purge
  - security
---
## Objetivo
Cubrir de forma nativa y en 1 clic dos flujos críticos del trabajo real con proyectos personales y de clientes:
1. **Publicación Remota Flexible (`Publish Repository` & Gestión de Remotes):**
   - **Caso Cliente (trabajo local primero, credenciales/URL después):** trabajar localmente tras `git init` y, cuando el cliente comparta la URL del repositorio vacío, vincular `origin` (`SSH` o `HTTPS`) y publicar la rama actual (`git push -u origin HEAD`) o actualizar la URL de un remote existente.
   - **Caso Personal (creación 1-clic desde GitLoom):** crear el repositorio remoto directamente desde GitLoom (nombre, descripción, **Privado / Público**, protocolo **SSH / HTTPS**) consumiendo la API del proveedor (`GitHub`, `GitLab` / `GitLab Self-Hosted`, `Bitbucket`) mediante el **App Token guardado en el Keychain** del `GitProfile` (`SPEC-005`), configurando `origin` y empujando la rama inicial automáticamente.
2. **Higiene de Archivos y Rescate de Historial (`.gitignore` & `Purge File from History`):**
   - **Prevención en Staging:** menú contextual sobre archivos para agregar ruta o extensión a `.gitignore` y dejar de rastrearlos (`git rm --cached --ignore-unmatch`) conservando intacto el archivo local.
   - **Rescate ante Push Protection / Secretos en commits previos:** acción guiada `Purge File from History` que respalda la copia local del archivo, reescribe el índice del historial local para eliminar el archivo de commits anteriores, limpia `refs/original/**`, lo añade a `.gitignore` y restaura el archivo en el árbol de trabajo.

## Arquitectura Hexagonal
- **Dominio (`crates/domain`):** `RemoteInfo`, `RemoteTransport` (`Ssh`, `Https`), `CreateRemoteRepoRequest`, `CreatedRemoteRepo`.
- **Puertos (`crates/application/src/ports.rs`):**
  - Extender `GitQueryPort` con `list_remotes`.
  - Extender `GitCommandPort` con `add_remote`, `set_remote_url`, `remove_remote`, `ignore_and_untrack` y `purge_file_from_history`.
  - Nuevo `RemoteHostingPort` para aprovisionar repositorios vía API REST de GitHub / GitLab / Bitbucket usando el secreto del perfil en `SecretStorePort`.
- **UI (`apps/desktop/src/features/remotes/` & `StagingPanel.tsx`):**
  - Botón `Publish` inteligente en toolbar + gestor de Remotes en Sidebar/Modal (`PublishRepoModal.tsx`).
  - Menú contextual en archivos de `StagingPanel.tsx` + modal de confirmación `PurgeHistoryModal.tsx`.
