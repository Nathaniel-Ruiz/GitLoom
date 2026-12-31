---
id: CHANGE-046
timestamp: '2026-12-31T08:58:23.740Z'
taskId: TASK-013
specId: SPEC-004
authorBrain: developer
type: feat
summary: >-
  Endurecimiento multiplataforma (Windows CREATE_NO_WINDOW, atajos dinámicos
  ⌘/Ctrl) y GitHub Actions de release (TASK-013)
files:
  - path: crates/infra-git/src/command_cli.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src/shared/platform.ts
    action: created
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/features/staging/StagingPanel.tsx
    action: modified
  - path: apps/desktop/src/features/logs/ActivityLogDrawer.tsx
    action: modified
  - path: .github/workflows/release.yml
    action: created
---
Endurecimiento multiplataforma de GitLoom: aplicado `CREATE_NO_WINDOW` (`0x08000000`) bajo `#[cfg(target_os = "windows")]` en todos los comandos `git` (`command_cli.rs`) y apertura de navegador (`commands.rs`), añadido helper `shared/platform.ts` (`IS_MAC`, `formatShortcut`) para adaptar dinámicamente `⌘` en macOS y `Ctrl+` en Windows/Linux en toda la interfaz, y creado `.github/workflows/release.yml` con `tauri-apps/tauri-action` en matriz para macOS (`aarch64` y `x86_64`), Windows y Linux (Ubuntu 22.04 con `libwebkit2gtk-4.1-dev` y `libsecret-1-dev`).
