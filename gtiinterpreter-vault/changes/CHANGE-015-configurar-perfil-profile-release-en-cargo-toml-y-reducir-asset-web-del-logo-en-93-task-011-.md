---
id: CHANGE-015
timestamp: '2026-12-27T06:31:06.414Z'
taskId: TASK-011
specId: SPEC-004
authorBrain: developer
type: chore
summary: >-
  Configurar perfil [profile.release] en Cargo.toml y reducir asset web del logo
  en 93% (TASK-011)
files:
  - path: Cargo.toml
    action: modified
  - path: apps/desktop/src/assets/logo.png
    action: modified
---
Se agregó `[profile.release]` (`lto = "thin"`, `codegen-units = 1`, `opt-level = 3`, `strip = true`) en `Cargo.toml` raíz para generar binarios de producción rápidos y compactos, y se optimizó `apps/desktop/src/assets/logo.png` a `256×256` PNG reduciendo el asset del bundle web un 93% (de `1,123.02 kB` a `75.21 kB`) conservando intactos los íconos nativos 1024px en `apps/desktop/src-tauri/icons/`. Verificado con `anvil_run_harness` (`8/8` tests Rust + `pnpm build`).
