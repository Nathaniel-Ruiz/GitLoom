---
id: TASK-013
title: Endurecimiento multiplataforma (Windows/Linux) y GitHub Actions de release
specId: SPEC-004
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-011
---
Asegurar compatibilidad multiplataforma (macOS, Windows y Linux) y automatizar builds de release:

1. En `crates/infra-git/src/command_cli.rs`, aplicar `std::os::windows::process::CommandExt::creation_flags(0x08000000)` (`CREATE_NO_WINDOW`) bajo `#[cfg(target_os = "windows")]` para evitar que parpadee una ventana de consola en Windows al ejecutar comandos `git`.
2. Crear un helper ligero de detección de plataforma en `apps/desktop/src/shared/` para mostrar `⌘` en macOS y `Ctrl` en Windows/Linux en placeholders y tooltips de atajos.
3. Crear `.github/workflows/release.yml` usando `tauri-apps/tauri-action` con matriz `macos-latest`, `windows-latest` y `ubuntu-22.04` (incluyendo dependencias de WebKitGTK en Linux) para generar `.dmg`, `.msi`/`.exe` y `.AppImage`/`.deb` en tags `v*` o `workflow_dispatch`.
4. Verificar que `cargo test --offline` y `pnpm --dir apps/desktop build` pasen sin warnings.
