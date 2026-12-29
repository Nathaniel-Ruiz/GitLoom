# Etapa 7 — Módulo de Configuración, Preferencias Git y Sistema de 3 Temas (`SPEC-007`)

Documento de cierre técnico, catálogo de Design Tokens CSS, contratos de `GitPreferences`, comandos IPC y auditoría de trazabilidad correspondiente a la **Etapa 7** de **GitLoom**.

---

## 1. Motor de 3 Temas Visuales y Prevención de FOUC

### Paleta Oficial de Design Tokens (`apps/desktop/src/index.css`)
Los tokens viven en `:root` bajo el selector `[data-theme="dark" | "gray" | "light"]` y se exponen como utilidades semánticas en Tailwind v4 mediante `@theme inline`:

| Token CSS | `dark` (Oscuro) | `gray` (Gris / Graphite) | `light` (Claro) | Uso principal |
| :--- | :--- | :--- | :--- | :--- |
| `color-scheme` | `dark` | `dark` | `light` | Scrollbars, controles nativos y canvas del WebView |
| `--surface-0` | `#0d1117` | `#1c2128` | `#ffffff` | Lienzo principal, grafo de commits, inputs y código |
| `--surface-1` | `#131922` | `#22272e` | `#f3f5f8` | Barra superior, cabeceras, compositor y modales `<dialog>` |
| `--surface-2` | `#10161f` | `#1f242c` | `#f8fafc` | Sidebar izquierdo, Inspector derecho y tarjetas |
| `--surface-3` | `#1a2230` | `#2d333b` | `#eaeef4` | Controles secundarios elevados y pills activas |
| `--border-subtle` | `#253042` | `#373e47` | `#d0d7de` | Bordes de paneles, inputs y divisores |
| `--text-primary` | `#e6edf3` | `#e2e8f0` | `#0f172a` | Texto principal con contraste WCAG AA/AAA |
| `--text-muted` | `#8b9bb4` | `#909dab` | `#57606a` | Metadatos, etiquetas secundarias y timestamps |
| `--diff-add-bg` / `fg` | `rgba(16,185,129,.14)` / `#d1fae5` | *(hereda dark)* | `#dafbe1` / `#064e3b` | Líneas añadidas en DiffViewer (Unified & Split) |
| `--diff-del-bg` / `fg` | `rgba(244,63,94,.14)` / `#ffe4e6` | *(hereda dark)* | `#ffebe9` / `#881337` | Líneas eliminadas en DiffViewer |

- **Carga sin parpadeo (Zero-FOUC):** `apps/desktop/index.html` incluye `<meta name="color-scheme" content="dark light">` seguido de un script síncrono mínimo en `<head>` que lee `localStorage.getItem("gitloom.theme")` y fija `document.documentElement.dataset.theme` y el `content` del `<meta>` antes del primer pintado.
- **Reactividad (`apps/desktop/src/shared/theme.ts`):** `useTheme()` sincroniza cambios en caliente y escucha el evento `storage` entre ventanas.
- **Grafo SVG adaptable (`CommitGraphView.tsx`):** el halo circular alrededor de cada avatar usa `fill="var(--surface-0)"` y los badges/filas seleccionadas usan `color-mix(in oklab, <laneColor> ..., var(--surface-0))`.

---

## 2. Contrato `GitPreferences` y Ejecución en `infra-git`

### Modelo de Dominio (`crates/domain/src/model.rs`)
- **`PullStrategy`:** `Merge` (`--no-rebase`), `Rebase` (`--rebase`), `FastForwardOnly` (`--ff-only`).
- **`MergeStrategy`:** `Default` (fast-forward cuando es posible), `NoFastForward` (`--no-ff`), `Squash` (`--squash`).
- **`GitPreferences`** (`#[serde(rename_all = "camelCase")]`, persistido con `#[serde(default)]` en `JsonConfigStore`):
  - `default_branch_name`: `"main"` por defecto (validado sin espacios ni vacío en `PreferencesSlice`).
  - `pull_strategy`: `PullStrategy::Merge` por defecto.
  - `merge_strategy`: `MergeStrategy::Default` por defecto.
  - `auto_prune_on_fetch`: `true` (`git fetch --all --prune`).
  - `auto_set_upstream_on_push`: `true` (verifica `git rev-parse --abbrev-ref --symbolic-full-name @{u}`; si la rama local aún no tiene upstream, ejecuta automáticamente `git push --set-upstream <remote> HEAD`).
  - `auto_stash`: `true` (añade `--autostash` en `git rebase` y en `git pull` con `Merge`/`Rebase`).

### Inicialización y Ramas *Unborn*
- **`GitCliCommandAdapter::init_repository`:** crea el directorio destino si no existe y ejecuta `git init -b <default_branch>` (con respaldo `git init` + `git symbolic-ref HEAD refs/heads/<default_branch>`).
- **`Git2QueryAdapter::open_summary`:** cuando `repo.head()` reporta una rama recién creada sin commits (*unborn branch*), resuelve `HEAD` mediante `find_reference("HEAD")?.symbolic_target()` extrayendo el nombre de `refs/heads/<branch>` para mostrar la rama activa desde el primer instante.

---

## 3. Módulo Central de Configuración (`SettingsModal.tsx`) y Contratos IPC

### Comandos Tauri IPC (`apps/desktop/src-tauri/src/commands.rs`)
| Comando IPC | Entrada | Retorno | Propósito |
| :--- | :--- | :--- | :--- |
| `get_git_preferences` | — | `GitPreferences` | Carga las preferencias globales de flujo Git. |
| `save_git_preferences` | `{ preferences }` | `GitPreferences` | Valida y persiste `GitPreferences` en `config.json`. |
| `init_repository` | `{ repoPath, defaultBranch?, limit? }` | `RepoSnapshot` | Inicializa un repo nuevo en `defaultBranch`, inicia su watcher y devuelve el snapshot. |
| `rebase_branch` | `{ repoPath, ontoBranch }` | `CommandOutput` | Ejecuta `git rebase [--autostash] <ontoBranch>` respetando la identidad activa. |

### Estructura de `SettingsModal.tsx` (`⚙️` / `⌘,` / `Ctrl+,`)
Construido sobre `<dialog>` nativo con un `tablist` vertical accesible por teclado (`ArrowUp`/`ArrowDown`/`Home`/`End`):
1. **Apariencia:** selector con previsualización en vivo de los temas **Oscuro**, **Gris** y **Claro**.
2. **Git & Flujo:** presets (`main`, `master`, `develop`, `trunk`) e input para `defaultBranchName`, tarjetas de estrategia de `Pull` y `Merge`, y switches nativos (`<input type="checkbox" switch>`) para automatizaciones.
3. **Proveedores & Perfiles:** reutiliza `ProfilesManagerSection` para configurar proveedores (`GitHub`, `GitLab`, `Bitbucket`, `Custom / Self-Hosted`), identidad local, llaves SSH y tokens en Keychain.
4. **IA Local:** selector del modelo preferido (`1.5B Ligero Recomendado` vs `0.5B Ultraligero`) preparado para el Sidecar On-Demand de `SPEC-006`.

---

## 4. Matriz de Trazabilidad y Auditoría (`SPEC-007`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-028` | `CHANGE-020` | Motor de 3 temas (`dark`, `gray`, `light`), tokens CSS, carga sin FOUC y migración de toda la UI | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-031` | `CHANGE-021` | `GitPreferences`, `PreferencesSlice`, `init_repository`, `rebase_branch`, estrategias pull/merge/push + tests | `anvil_run_harness` (`14/14` tests + `pnpm build`) | ✅ |
| `TASK-029` | `CHANGE-022` | `SettingsModal.tsx` (4 secciones), atajo global `⌘,`, `Init New Repository` y `Rebase onto...` | `anvil_run_harness` (`pnpm build`) | ✅ |
| `TASK-030` | `CHANGE-023` | Documentación técnica `etapa-7-configuracion-y-temas.md`, actualización de `README.md` y cierre de `SPEC-007` | `anvil_run_harness` (`cargo test && pnpm build`) | ✅ |
