# Etapa 2 — Operaciones Diarias Completas (`SPEC-002`)

Documento de cierre técnico, catálogo CQRS/IPC y auditoría de trazabilidad correspondiente a la **Etapa 2** de **GitLoom**.

---

## 1. Catálogo de Puertos CQRS (`crates/application/src/ports.rs`)

### `GitQueryPort` — Lecturas Rápidas (`crates/infra-git/src/query_git2.rs` vía `git2`)
| Método | Entrada | Salida | Notas Técnicas |
| :--- | :--- | :--- | :--- |
| `open_summary` | `repo_path` | `RepoSummary` | Descubre raíz del repo, rama actual, `HEAD` y contadores `ahead`/`behind`. |
| `list_branches` | `repo_path` | `Vec<BranchInfo>` | Lista ramas locales y remotas con upstream y divergencia. |
| `list_commits` | `repo_path, limit` | `Vec<CommitSummary>` | Recorrido topológico (`TOPOLOGICAL \| TIME`) incluyendo todas las refs locales/remotas. |
| `list_stashes` | `repo_path` | `Vec<StashEntry>` | `Repository::stash_foreach` devolviendo `index`, `message` y `oid`. |
| `working_status` | `repo_path` | `WorkingTreeStatus` | Archivos `staged` y `unstaged` con detección de renames y untracked. |
| `commit_diff` | `repo_path, oid` | `Vec<DiffFile>` | Diff completo contra el primer padre con hunks y `rawPatch`. |
| `working_file_diff` | `repo_path, file_path, staged` | `DiffFile` | Diff individual (`tree_to_index` o `index_to_workdir`) con `raw_patch` exacto por hunk. |

### `GitCommandPort` — Escrituras y Remotos (`crates/infra-git/src/command_cli.rs` vía `git` CLI)
| Método | Comando Git Subyacente | Notas Técnicas |
| :--- | :--- | :--- |
| `stage_file` / `stage_all` | `git add -- <file>` / `git add -A` | Respeta `.gitignore` y permisos. |
| `unstage_file` / `unstage_all` | `git restore --staged` (fallback `git rm --cached`) | Soporta repos con `HEAD` inicial aún sin commits (*unborn HEAD*). |
| `discard_file` | `git checkout -- <file>` / `git clean -fd -- <file>` | Limpia archivos modificados o untracked previa confirmación. |
| `apply_hunk_patch` | `git apply --cached --unidiff-zero [--reverse] -` | Recibe `DiffHunk.raw_patch` exacto por `stdin` para stage/unstage granular. |
| `commit` / `commit_amend` | `git commit -m` / `git commit --amend -m` | Hereda firma GPG, identidad y hooks `pre-commit`/`commit-msg`. |
| `create_branch` | `git switch -c <name> [start]` / `git branch <name> [start]` | Permite crear rama en `HEAD` o sobre cualquier commit histórico (`start_point`). |
| `checkout_branch` | `git switch <name>` / `git switch --track <remote>` | Detecta automáticamente refs remotas (`origin/...`) creando o reutilizando rama local con tracking. |
| `merge_branch` | `git merge <branch>` | Fusiona la rama seleccionada sobre la rama activa. |
| `cherry_pick` | `git cherry-pick <oid>` | Aplica un commit puntual sobre la rama activa. |
| `reset_to_commit` | `git reset --soft\|--mixed\|--hard <oid>` | Tipado con `ResetMode` en `crates/domain/src/model.rs`. |
| `stash_save` / `apply` / `pop` / `drop` | `git stash push [-u] [-m]` / `apply` / `pop` / `drop` | Opera sobre `stash@{index}`. |
| `fetch` / `pull` / `push` | `git fetch --all --prune` / `git pull` / `git push` | Hereda SSH agent y credential helpers del sistema. |

---

## 2. Comandos Tauri IPC (`apps/desktop/src-tauri/src/commands.rs`)

- **Lecturas:** `list_recent_repositories`, `open_repository`, `get_repo_snapshot`, `get_commit_graph`, `get_commit_diff`, `get_working_file_diff`.
- **Staging & Hunks:** `stage_file`, `unstage_file`, `stage_all`, `unstage_all`, `discard_file`, `stage_hunk`, `unstage_hunk`, `create_commit`, `create_commit_amend`.
- **Ramas & Historial:** `create_branch` (con `start_point`), `checkout_branch`, `merge_branch`, `cherry_pick`, `reset_to_commit`.
- **Stash & Remotos:** `stash_save`, `stash_apply`, `stash_pop`, `stash_drop`, `git_fetch`, `git_pull`, `git_push`.

---

## 3. Flujos de Usuario Implementados en UI

1. **Menú Contextual Nativo (`apps/desktop/src/shared/ContextMenu.tsx`):**
   - Implementado sobre Top Layer nativo con `popover="manual"`, desplazamiento `+2px` y listener `pointerdown` diferido al siguiente animation frame para evitar que el evento `mouseup` al soltar clic derecho en macOS `WKWebView` cierre el menú.
   - **Sobre un commit:** *Create branch here...*, *Cherry-pick commit*, *Reset Soft / Mixed / Hard* (con `<dialog>` de confirmación destructiva para `Hard`), y *Copy SHA*.
   - **Sobre una rama (local o remota):** *Checkout*, *Merge into current branch* y *Copy branch name*.
2. **Flujo Inteligente "Stash & Switch" (`apps/desktop/src/App.tsx`):**
   - Cuando `checkout_branch` detecta conflicto con archivos modificados (`would be overwritten`), abre un modal `<dialog>` que ofrece guardar un auto-stash, cambiar de rama y opcionalmente reaplicar (`stash pop`) los cambios en un solo clic.
3. **Gestión de Stashes (`Sidebar.tsx` + `App.tsx`):**
   - Botón `Stash` en la barra superior con mensaje opcional e inclusión de archivos untracked (`-u`).
   - Sección colapsable `Stashes` en el Sidebar con acciones rápidas *Apply*, *Pop* y *Drop* (con confirmación).
4. **Amend & Hunk Staging (`StagingPanel.tsx` + `DiffViewer.tsx`):**
   - Checkbox `Amend last commit` que precarga el mensaje completo de `HEAD` y habilita enmendar mensaje y/o cambios staged.
   - Botón `Stage hunk` / `Unstage hunk` en la cabecera de cada hunk al inspeccionar archivos del Working Tree, recargando el diff restante al instante.

---

## 4. Matriz de Trazabilidad y Auditoría (`SPEC-002`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-004` | `CHANGE-005` | `ResetMode`, `CommitsSlice`, `merge`, `cherry-pick`, `reset` + IPC + test integración | `anvil_run_harness` (2/2 `infra-git`) | ✅ |
| `TASK-005` | `CHANGE-006` | `StashEntry`, `StashSlice`, `git2` + CLI, IPC, Sidebar `Stashes` y modales | `anvil_run_harness` (6/6 Rust + build) | ✅ |
| `TASK-006` | `CHANGE-007` | `ContextMenu.tsx`, clic derecho en commits/ramas y `create_branch` con `start_point` | `anvil_run_harness` + `cargo test` | ✅ |
| `TASK-018` | `CHANGE-008` | Fix clic derecho macOS (`popover="manual"`), modal *Stash & Switch* y checkout remoto | `anvil_run_harness` (6/6 Rust + build) | ✅ |
| `TASK-007` | `CHANGE-009` | `DiffHunk.raw_patch`, `commit_amend`, `stage_hunk`/`unstage_hunk` + UI + test integración | `anvil_run_harness` (4/4 `infra-git` + build) | ✅ |
| `TASK-015` | `CHANGE-010` | Documentación técnica de Etapa 2, roadmap y cierre de `SPEC-002` | `anvil_run_harness` | ✅ |
