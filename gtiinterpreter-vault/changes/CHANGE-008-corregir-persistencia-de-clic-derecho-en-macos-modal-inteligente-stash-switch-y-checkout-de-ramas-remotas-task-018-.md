---
id: CHANGE-008
timestamp: '2026-12-22T15:20:19.608Z'
taskId: TASK-018
specId: SPEC-002
authorBrain: developer
type: fix
summary: >-
  Corregir persistencia de clic derecho en macOS, modal inteligente Stash &
  Switch y checkout de ramas remotas (TASK-018)
files:
  - path: apps/desktop/src/shared/ContextMenu.tsx
    action: modified
  - path: apps/desktop/src/App.tsx
    action: modified
  - path: apps/desktop/src/features/sidebar/Sidebar.tsx
    action: modified
  - path: crates/infra-git/src/command_cli.rs
    action: modified
---
Se corrigió la persistencia del menú contextual en macOS `WKWebView` usando `popover="manual"` (Top Layer nativo) con cierre explícito en `Escape`, `blur`/`resize` o un nuevo `pointerdown` en el siguiente animation frame (inmune al `mouseup` al soltar el clic derecho). Además, se implementó el flujo inteligente **Stash & Switch** en `App.tsx` (modal `<dialog>` nativo de 1 clic cuando `checkoutBranch` detecta archivos modificados en conflicto, con opción de reaplicar el stash en la rama destino) y se habilitó el checkout directo de ramas remotas (`origin/...` con `--track`) en `command_cli.rs` y `Sidebar.tsx`. Verificado con `anvil_run_harness`.
