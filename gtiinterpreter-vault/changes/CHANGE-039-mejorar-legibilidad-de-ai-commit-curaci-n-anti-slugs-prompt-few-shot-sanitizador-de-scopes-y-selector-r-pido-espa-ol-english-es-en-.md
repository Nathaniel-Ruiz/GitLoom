---
id: CHANGE-039
timestamp: '2026-12-31T04:02:45.437Z'
taskId: TASK-025
specId: SPEC-006
authorBrain: developer
type: refactor
summary: >-
  Mejorar legibilidad de ✨ AI Commit: curación anti-slugs, prompt few-shot,
  sanitizador de scopes y selector rápido Español/English (ES/EN)
files:
  - path: crates/domain/src/ai.rs
    action: modified
  - path: crates/domain/src/lib.rs
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/slices/ai.rs
    action: modified
  - path: crates/infra-storage/src/json_store.rs
    action: modified
  - path: crates/infra-ai/src/openai_client.rs
    action: modified
  - path: crates/infra-ai/src/sidecar.rs
    action: modified
  - path: apps/desktop/src-tauri/src/state.rs
    action: modified
  - path: apps/desktop/src-tauri/src/commands.rs
    action: modified
  - path: apps/desktop/src-tauri/src/lib.rs
    action: modified
  - path: apps/desktop/src/shared/types.ts
    action: modified
  - path: apps/desktop/src/shared/ipc.ts
    action: modified
  - path: apps/desktop/src/features/ai/AiModelManagerSection.tsx
    action: modified
  - path: apps/desktop/src/features/ai/AiSetupModal.tsx
    action: modified
  - path: apps/desktop/src/features/settings/SettingsModal.tsx
    action: modified
  - path: apps/desktop/src/features/staging/StagingPanel.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
---
Mejora integral de legibilidad y calidad humana para mensajes generados por **`✨ AI Commit`** (`SPEC-006`):

1. **Curación de Diffs Anti-Slugs (`crates/application/src/slices/ai.rs`):**
   - `build_smart_staged_diff_excerpt` ordena archivos priorizando código fuente real sobre documentación y omite archivos autogenerados de bitácoras/vaults (`*-vault/changes/*`, `*-vault/tasks/*`, `.anvil/*`) cuando hay cambios de código, evitando que modelos pequeños (`1.5B` / `0.5B`) copien slugs largos con acentos rotos.
   - `infer_clean_scope` sugiere un `scope` limpio de 1 sola palabra (`pr`, `ai`, `conflicts`, `logs`, `remotes`, `settings`, `git`, etc.).
2. **Selector de Idioma (`Español` / `English`) sin Spanglish (`crates/domain`, `infra-storage`, `infra-ai`, `StagingPanel.tsx`, `AiModelManagerSection.tsx`):**
   - `AiOutputLanguage` (`Spanish` por defecto | `English`) persistido en `config.json`, configurable en `Configuración → IA Local` y mediante un botón rápido **`ES` / `EN`** pegado a **`✨ AI Commit`** en `StagingPanel.tsx`.
   - Prompt *few-shot* (`build_commit_prompts`) con ejemplo explícito **INCORRECTO vs CORRECTO**, límite de `<= 68` caracteres en el encabezado y 2–3 bullets cortos cuando aplica.
3. **Post-Sanitizador Determinista (`sanitize_commit_message`):**
   - Simplifica automáticamente rutas dentro del scope (`feat(apps/desktop):` → `feat(desktop):`, `fix(crates/infra-ai/src/sidecar.rs):` → `fix(sidecar):`) y repara slugs multi-guion accidentales en prosa con espacios.
