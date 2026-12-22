---
id: TASK-018
title: >-
  Corregir persistencia de clic derecho en macOS y flujo inteligente Stash &
  Switch
specId: SPEC-002
assignedBrain: developer
status: passed
testCommand: cargo test --offline && pnpm --dir apps/desktop build
dependencies:
  - TASK-005
  - TASK-006
---
Corregir UX de menú contextual en macOS y flujo de cambio de rama con cambios sin guardar:

1. En `apps/desktop/src/shared/ContextMenu.tsx`, usar `popover="manual"` (conservando Top Layer) y gestionar el cierre únicamente en `keydown` (`Escape`), `blur` de ventana o un nuevo `pointerdown` fuera del menú, evitando que el `mouseup` al soltar el clic derecho en macOS `WKWebView` cierre el menú prematuramente.
2. En `apps/desktop/src/App.tsx`, interceptar cuando `checkoutBranch` falle por cambios locales sin guardar (`would be overwritten` / `Please commit your changes or stash them`) y abrir un `<dialog>` nativo **"Stash & Switch Branch?"** que permita en 1 clic hacer auto-stash (`Auto-stash before switching to <branch>`), cambiar de rama y opcionalmente reaplicar (`stash pop`) los cambios en la nueva rama.
3. Permitir también hacer checkout de ramas remotas (`origin/...`) desde el `Sidebar` creando/usando su rama local con tracking (`git switch --track` / rama local equivalente).
