---
id: TASK-011
title: Configurar perfil release en Cargo.toml y optimizar asset del logo web
specId: SPEC-004
assignedBrain: developer
status: pending
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies: []
---
Optimizar el proyecto para compilación de producción:

1. Agregar `[profile.release]` en `Cargo.toml` raíz (`lto = "thin"`, `codegen-units = 1`, `strip = true`, `opt-level = 3`).
2. Redimensionar `apps/desktop/src/assets/logo.png` a `256x256` para reducir el bundle web de ~1.1 MB a < 60 KB (los íconos nativos 1024px ya fueron generados en `apps/desktop/src-tauri/icons/`).
3. Verificar que `pnpm --dir apps/desktop build` y `cargo test --offline` pasen sin warnings.
