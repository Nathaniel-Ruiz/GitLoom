---
id: CHANGE-028
timestamp: '2026-12-29T15:30:51.528Z'
taskId: TASK-023
specId: SPEC-006
authorBrain: developer
type: feat
summary: >-
  Definir catálogo IA Local (1.5B/0.5B), parser puro de conflictos, puertos
  AiAssistantPort/RepoFilePort y slices AiSlice + ConflictsSlice (TASK-023)
files:
  - path: crates/domain/src/ai.rs
    action: created
  - path: crates/domain/src/conflict.rs
    action: created
  - path: crates/domain/src/error.rs
    action: modified
  - path: crates/domain/src/lib.rs
    action: modified
  - path: crates/domain/Cargo.toml
    action: modified
  - path: crates/application/src/ports.rs
    action: modified
  - path: crates/application/src/lib.rs
    action: modified
  - path: crates/application/src/slices/mod.rs
    action: modified
  - path: crates/application/src/slices/ai.rs
    action: created
  - path: crates/application/src/slices/conflicts.rs
    action: created
  - path: crates/infra-storage/src/json_store.rs
    action: modified
  - path: crates/infra-git/src/repo_files.rs
    action: created
  - path: crates/infra-git/src/lib.rs
    action: modified
---
Implementación del núcleo de dominio, parser/resolvedor puro de conflictos y casos de uso de IA Local On-Demand (`SPEC-006` / `TASK-023`):

1. **Dominio (`crates/domain`):**
   - `ai.rs`: `AiModelTier` (`Light` recomendado `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf` ~980 MB y `Ultralight` `Qwen2.5-Coder-0.5B-Instruct-Q4_K_M.gguf` ~390 MB), `AiModelSpec`, `AiRuntimeState`, `AiRuntimeStatus` (`idle_timeout_secs = 150`), `AiDownloadProgress` y `ConflictResolutionSuggestion`.
   - `conflict.rs`: `ConflictBlock`, `FileConflictsReport`, `ConflictResolutionChoice` (`Ours`, `Theirs`, `Both`, `Custom(String)`), `ConflictResolutionResult` y funciones puras `parse_conflict_blocks` y `apply_conflict_resolution` con soporte de marcadores estándar (`<<<<<<<` / `=======` / `>>>>>>>`), `diff3` (`|||||||`), lados vacíos, preservación de saltos de línea LF/CRLF y contexto adyacente.
   - `error.rs`: variante `DomainError::AiError`.
2. **Aplicación e Infraestructura (`crates/application`, `crates/infra-storage`, `crates/infra-git`):**
   - `ports.rs`: `AiAssistantPort`, `RepoFilePort` y persistencia `load_preferred_ai_tier` / `save_preferred_ai_tier` en `ConfigStorePort` (`JsonConfigStore`).
   - `slices/ai.rs`: `AiSlice` con truncado inteligente de diffs staged (`MAX_DIFF_EXCERPT_CHARS`, resumen automático de lockfiles/binarios) y sanitización de mensajes/code-fences.
   - `slices/conflicts.rs` y `infra-git/src/repo_files.rs`: `ConflictsSlice` + `LocalRepoFileAdapter` con validación anti-path-traversal, resolución por bloque y `auto_stage_when_clear` al llegar a `0` conflictos.
