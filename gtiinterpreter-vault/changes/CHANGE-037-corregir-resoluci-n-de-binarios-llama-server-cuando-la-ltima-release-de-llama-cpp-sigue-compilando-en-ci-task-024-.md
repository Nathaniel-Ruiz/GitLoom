---
id: CHANGE-037
timestamp: '2026-12-31T03:27:49.858Z'
taskId: TASK-024
specId: SPEC-006
authorBrain: developer
type: fix
summary: >-
  Corregir resolución de binarios llama-server cuando la última release de
  llama.cpp sigue compilando en CI (TASK-024)
files:
  - path: crates/infra-ai/src/downloader.rs
    action: modified
  - path: crates/infra-ai/src/sidecar.rs
    action: modified
---
Corrección en el descargador interno de `llama-server` (`crates/infra-ai/src/downloader.rs`) tras diagnóstico real desde la Consola de Procesos (`>_ Procesos`):

- **Causa raíz:** `ggml-org/llama.cpp` publica tags continuos varias veces al día (`b13845`, `b13844`, ...). Mientras GitHub Actions aún está compilando una release recién creada, `/releases/latest` apunta al tag nuevo con solo una fracción de los binarios subidos (ej. únicamente `cudart-*`), causando que `macos/aarch64` no apareciera aún en ese tag.
- **Solución:** Consultar `/releases?per_page=10` y recorrer de la release más reciente hacia atrás hasta elegir la primera release no-draft que ya tenga publicado el archivo precompilado para `(os, arch)` (`macos-arm64`, `win-cpu-x64`, `ubuntu-x64`, `ubuntu-arm64`), además de preservar symlinks ligeros de `.dylib`/`.so` en Unix y añadir prueba unitaria de regresión.
