# GitLoom

Personal, lightweight Git desktop client built with **Tauri v2**, **Rust**, **React**, **TypeScript**, and **Tailwind CSS v4**.

## Architecture

- **Hexagonal (Ports & Adapters)** enforced via a **Cargo Workspace** so `domain` and `application` stay decoupled from `git2`, the Git CLI, storage, and Tauri.
- **Lightweight CQRS**:
  - `GitQueryPort` → fast reads via `git2` (`crates/infra-git/src/query_git2.rs`).
  - `GitCommandPort` → writes & remote operations via `git` CLI (`crates/infra-git/src/command_cli.rs`) so your SSH keys, credential helpers, GPG signing, and hooks work out of the box.
- **Vertical Slices**:
  - Backend: `crates/application/src/slices/` (`repository`, `graph`, `diff`, `staging`, `branches`, `commits`, `stash`, `remotes`).
  - Frontend: `apps/desktop/src/features/` (`sidebar`, `graph`, `staging`, `diff`).

## Workspace Layout

```text
├── Cargo.toml                 # Cargo Workspace root
├── crates/
│   ├── domain/                # Pure models + commit-graph lane engine
│   ├── application/           # CQRS ports (traits) + vertical slices
│   ├── infra-git/             # git2 (queries) + git CLI (commands)
│   └── infra-storage/         # JSON store for recent repositories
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
- [ ] **Etapa 4 (`SPEC-004`)** — Empaquetado y distribución multiplataforma (macOS, Windows y Linux).
