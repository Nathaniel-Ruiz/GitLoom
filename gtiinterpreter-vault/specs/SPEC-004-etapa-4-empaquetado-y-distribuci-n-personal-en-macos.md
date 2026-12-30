---
id: SPEC-004
title: Etapa 4 — Empaquetado y Distribución Multiplataforma (macOS, Windows y Linux)
status: approved
version: 1.1.0
author: Architect Brain
assignedBrain: architect
dependencies:
  - SPEC-001
  - SPEC-002
  - SPEC-003
  - SPEC-005
  - SPEC-006
  - SPEC-007
  - SPEC-008
  - SPEC-009
  - SPEC-010
  - SPEC-011
acceptanceCriteria:
  - >-
    Cargo.toml incluye perfil [profile.release] optimizado para binario compacto
    y rápido (lto, codegen-units = 1, strip = true).
  - >-
    El asset del logo usado en la UI web está optimizado (256x256 PNG ligero)
    manteniendo los íconos nativos 1024x1024 (.icns, .ico, .png) en src-tauri/icons/.
  - >-
    infra-git oculta la ventana de consola en Windows (CREATE_NO_WINDOW bajo
    #[cfg(target_os = "windows")]) y los textos de atajos en la UI se adaptan
    al sistema operativo (⌘ en macOS, Ctrl en Windows/Linux).
  - >-
    pnpm tauri build genera correctamente GitLoom.app y el instalador .dmg en
    macOS sin errores.
  - >-
    Existe un workflow de GitHub Actions (.github/workflows/release.yml) con
    tauri-apps/tauri-action en matriz (macOS, Windows y Linux) para generar
    instaladores nativos (.dmg, .msi/.exe, .AppImage/.deb).
  - >-
    Se documenta el proceso de build e instalación local y multiplataforma en
    README.md.
tags:
  - etapa-4
  - release
  - cross-platform
  - macos
  - windows
  - linux
  - tauri
---
## Objetivo
Empaquetar **GitLoom** como aplicación nativa multiplataforma lista para uso diario en **macOS** (`.app` / `.dmg`), **Windows** (`.msi` / `.exe`) y **Linux** (`.AppImage` / `.deb`), optimizando tamaño de binario, memoria, ergonomía por SO y automatización de releases.

## Alcance Técnico
- **Optimización Release (`Cargo.toml`):** Perfil `[profile.release]` (`lto = "thin"`, `codegen-units = 1`, `opt-level = 3`, `strip = true`) y optimización del logo web (`apps/desktop/src/assets/logo.png` a 256×256).
- **Compatibilidad Multiplataforma:**
  - En `crates/infra-git/src/command_cli.rs`: aplicar `CommandExt::creation_flags(0x08000000)` (`CREATE_NO_WINDOW`) bajo `#[cfg(target_os = "windows")]` para evitar parpadeos de `cmd.exe` al ejecutar `git`.
  - En el frontend: helper `isMac` para mostrar `⌘` en macOS y `Ctrl` en Windows/Linux en placeholders/tooltips de atajos.
- **Build Local (macOS):** Ejecutar `pnpm tauri build` y validar `GitLoom.app` / `.dmg` (ícono, apertura de repos, RAM y arranque).
- **CI/CD Multiplataforma:** Configurar `.github/workflows/release.yml` usando `tauri-apps/tauri-action` con matriz `[macos-latest, windows-latest, ubuntu-22.04]` activable por tags `v*` o `workflow_dispatch`.
- **Documentación:** Actualizar `README.md` con requisitos e instrucciones de instalación para macOS, Windows y Linux.
