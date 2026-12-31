<p align="center">
  <img src="./apps/desktop/src/assets/logo.png" alt="GitLoom logo" width="120" /> 
</p>

# GitLoom

Personal, lightweight Git desktop client built with **Tauri v2**, **Rust**, **React**, **TypeScript**, and **Tailwind CSS v4**.

## Architecture

- **Hexagonal (Ports & Adapters)** enforced via a **Cargo Workspace** so `domain` and `application` stay decoupled from `git2`, the Git CLI, storage, and Tauri.
- **Lightweight CQRS**:
  - `GitQueryPort` → fast reads via `git2` (`crates/infra-git/src/query_git2.rs`).
  - `GitCommandPort` → writes & remote operations via `git` CLI (`crates/infra-git/src/command_cli.rs`) so your SSH keys, credential helpers, GPG signing, and hooks work out of the box.
- **Vertical Slices**:
  - Backend: `crates/application/src/slices/` (`repository`, `graph`, `diff`, `staging`, `branches`, `commits`, `stash`, `remotes`, `profiles`, `preferences`, `activity_log`, `ai`, `conflicts`, `pull_request`).
  - Frontend: `apps/desktop/src/features/` (`sidebar`, `graph`, `staging`, `diff`, `profiles`, `settings`, `remotes`, `logs`, `branches`, `ai`, `conflicts`, `pr`, `undo`, `insights`, `palette`).

## Workspace Layout

```text
├── Cargo.toml                 # Cargo Workspace root
├── crates/
│   ├── domain/                # Pure models, commit-graph lane engine + pure merge-conflict parser
│   ├── application/           # CQRS ports (traits) + vertical slices
│   ├── infra-ai/              # On-demand llama-server sidecar (OpenAI /v1/chat/completions + 150s idle shutdown)
│   ├── infra-git/             # git2 (queries) + git CLI (commands) + REST hosting + live process logger
│   └── infra-storage/         # JSON config store + OS Keychain adapter (keyring)
└── apps/
    └── desktop/               # Tauri v2 (src-tauri) + React/Tailwind UI (src)
```

## Development

```bash
# 1. Install frontend dependencies
cd apps/desktop && pnpm install

# 2. Run the desktop app in dev mode
pnpm tauri dev

# 3. Run Rust unit & integration tests (from repo root)
cargo test
```

## Roadmap (Anvil SDD)

Tracked in [`gtiinterpreter-vault/README.md`](gtiinterpreter-vault/README.md):

- [x] **Etapa 1 (`SPEC-001`)** — Commit graph estilo GitKraken (motor `hasIncoming`, columna de refs con línea guía, avatares con iniciales, codos a 90°, virtual scrolling y scroll horizontal independiente). Ver [`etapa-1-grafo.md`](gtiinterpreter-vault/docs/etapa-1-grafo.md).
- [x] **Etapa 2 (`SPEC-002`)** — Operaciones diarias completas (menú contextual en commits/ramas, checkout remoto y flujo *Stash & Switch*, merge, cherry-pick, reset, stash, amend y staging por hunk). Ver [`etapa-2-operaciones-git.md`](gtiinterpreter-vault/docs/etapa-2-operaciones-git.md).
- [x] **Etapa 3 (`SPEC-003`)** — File watcher automático (`notify` + evento `repo:changed`), paneles redimensionables, atajos globales (`⌘R`, `⌘F`, `⌘B`) y diff colapsable con modo *Side-by-Side* y resaltado de sintaxis. Ver [`etapa-3-ux-watcher-diff.md`](gtiinterpreter-vault/docs/etapa-3-ux-watcher-diff.md).
- [x] **Etapa 5 (`SPEC-005`)** — Perfiles Multi-Cuenta (identidad local `user.name`/`email`, proveedor, llave SSH dedicada y App Token en Keychain del SO con `GIT_ASKPASS` efímero por repositorio). Ver [`etapa-5-perfiles.md`](gtiinterpreter-vault/docs/etapa-5-perfiles.md).
- [x] **Etapa 7 (`SPEC-007`)** — Módulo Central de Configuración (`⚙️` / `⌘,`): **Git & Flujo** (rama principal, `init`, `rebase` vs `merge`, auto-upstream, auto-stash, prune), **Proveedores Git** (incluyendo self-hosted) y **Sistema de 3 Temas** (**Oscuro**, **Gris** y **Claro**). Ver [`etapa-7-configuracion-y-temas.md`](gtiinterpreter-vault/docs/etapa-7-configuracion-y-temas.md).
- [x] **Etapa 10 (`SPEC-010`)** — Publicación Remota (**Conectar URL Manual de Cliente** o **Crear Repo Remoto Automático vía API** en GitHub/GitLab/Bitbucket con Keychain), gestión de `remotes` e Higiene de Archivos (`.gitignore` + *Untrack* y **Purge File from History**). Ver [`etapa-10-publicacion-e-higiene.md`](gtiinterpreter-vault/docs/etapa-10-publicacion-e-higiene.md).
- [x] **Etapa 11 (`SPEC-011`)** — Consola de Procesos en Vivo (**`>_ Procesos`** con `⌘J`, streaming `process:log` sanitizado de Git/API/IA con `stdout`/`stderr` y duración) + **Rescate Quirúrgico en 1 Clic de Rama Protegida** (`GH013` / PR requerido) y protección local de rama principal. Ver [`etapa-11-consola-procesos-y-ramas-protegidas.md`](gtiinterpreter-vault/docs/etapa-11-consola-procesos-y-ramas-protegidas.md).
- [x] **Etapa 6 (`SPEC-006`)** — IA Local On-Demand (Sidecar `llama-server` con auto-apagado tras 150s de inactividad, descarga interna en 1 clic `1.5B` Recomendado / `0.5B` Ultraligero, `✨ AI Commit` y resolución asistida de Merge Conflicts). Ver [`etapa-6-ia-local-sidecar.md`](gtiinterpreter-vault/docs/etapa-6-ia-local-sidecar.md).
- [x] **Etapa 8 (`SPEC-008`)** — Plantillas de Pull Request (**Feature**, **Fix**, **Hotfix**, **Update/Refactor**, custom y autodetección `.github`/`.gitlab`) con comparación `base..head` vía `git2`, redacción asistida por IA Local (`ES | EN`) y apertura directa en navegador. Ver [`etapa-8-pr-templates-ia.md`](gtiinterpreter-vault/docs/etapa-8-pr-templates-ia.md).
- [x] **Etapa 9 (`SPEC-009`)** — Productividad Pro: **`↶ Undo` seguro vía Git Reflog**, **Command Palette (`⌘K` / `Ctrl+K`)** y **Estadísticas (Heatmap SVG, autores, archivos frecuentes) + Limpieza segura de ramas ya mergeadas (`git branch -d`)**. Ver [`etapa-9-productividad-pro.md`](gtiinterpreter-vault/docs/etapa-9-productividad-pro.md).
- [ ] **Etapa 4 (`SPEC-004`)** — Empaquetado final y distribución multiplataforma (macOS `.app`/`.dmg`, Windows `.msi`/`.exe` y Linux `.AppImage`/`.deb`).

## V2 Ideas (Future Roadmap)

> Nota para **GitLoom V2**:
> - **Git Worktrees visuales en 1 clic:** permitir abrir y gestionar múltiples ramas del mismo repositorio en carpetas hermanas simultáneas (`git worktree add/list/remove`), ideal para atender hotfixes o correr agentes en paralelo sin hacer stash ni interrumpir compilaciones activas.
