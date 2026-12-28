---
id: TASK-023
title: >-
  Definir catálogo IA (1.5B/0.5B), parser de conflictos y puertos
  AiAssistantPort
specId: SPEC-006
assignedBrain: developer
status: pending
testCommand: cargo test --offline -p domain -p application
dependencies: []
---
Definir el dominio, parser de conflictos y casos de uso para **IA Local On-Demand y Merge Conflicts (`SPEC-006`)**:

1. En `crates/domain`, añadir `AiModelTier` (`Light` recomendado `Qwen2.5-Coder-1.5B Q4_K_M ~980 MB` y `Ultralight` `Qwen2.5-Coder-0.5B Q4_K_M ~390 MB`), `AiRuntimeStatus`, `ConflictBlock`, `ConflictResolutionChoice` (`Ours`, `Theirs`, `Both`, `Custom(String)`) y un parser puro `parse_conflict_blocks` / `apply_conflict_resolution` para marcadores `<<<<<<<`, `=======`, `>>>>>>>` con tests unitarios exhaustivos.
2. En `crates/application`, definir `AiAssistantPort` (`status`, `set_preferred_tier`, `download_model`, `stop_engine`, `generate_commit_message`, `suggest_conflict_resolution`) y crear `AiSlice` + `ConflictsSlice`.
