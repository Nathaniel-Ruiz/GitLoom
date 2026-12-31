# Etapa 8 — Plantillas de Pull Request (Feature, Fix, Hotfix, Update) con IA Local (`SPEC-008`)

Documento de cierre técnico, jerarquía de plantillas de Pull Request / Merge Request, algoritmo de comparación de ramas con `git2`, redacción asistida por el Sidecar de IA Local (`1.5B` / `0.5B`), normalización de URLs web por proveedor y auditoría de trazabilidad correspondiente a la **Etapa 8** de **GitLoom**.

---

## 1. Jerarquía y Catálogo de Plantillas (`PrTemplate`)

`PullRequestSlice::list_templates(repo_path)` ensambla las plantillas disponibles en tres niveles de prioridad sin acoplar el dominio a sistemas de archivos ni a proveedores externos:

| Prioridad | Fuente (`PrTemplateSource`) | Origen | Comportamiento |
| :---: | :--- | :--- | :--- |
| **1** | **`repository`** (`Repo`) | `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE/*.md`, `docs/pull_request_template.md` y `.gitlab/merge_request_templates/*.md` | Autodescubiertas del working tree activo deduplicando rutas canónicas (insensible a mayúsculas en macOS/Windows). Inmutables en GitLoom, duplicables en 1 clic como plantilla custom. |
| **2** | **`builtin`** (`Estándar`) | `domain::builtin_pr_templates()` | **Feature** (`builtin-feature`), **Fix** (`builtin-fix`), **Hotfix** (`builtin-hotfix`) y **Update / Refactor** (`builtin-update`). Protegidas contra sobrescritura/eliminación (`id` reservado `builtin-*`). |
| **3** | **`user`** (`Custom`) | `JsonConfigStore` (`config.json` → `custom_pr_templates`) | CRUD completo desde **Configuración (`⌘,`) → Plantillas PR** con clasificación `PrChangeKind` (`feature`, `fix`, `hotfix`, `update`, `custom`) para guiar el enfoque del modelo local. |

Además, tanto el backend (`infer_pr_kind_from_name`) como `PullRequestModal.tsx` detectan automáticamente el estándar adecuado según el prefijo de la rama activa (`feat/`, `fix/`, `hotfix/`, `refactor/`, `chore/`).

---

## 2. Flujo Hexagonal: Comparación `git2` + Redacción On-Demand con IA Local

```mermaid
sequenceDiagram
    participant UI as PullRequestModal.tsx
    participant IPC as Tauri IPC (commands.rs)
    participant Slice as PullRequestSlice / AiSlice
    participant Git2 as Git2QueryAdapter (git2)
    participant Sidecar as LlamaSidecarManager (127.0.0.1)

    UI->>IPC: compare_pr_branches(repoPath, baseRef, headRef)
    IPC->>Slice: compare_branches(base, head)
    Slice->>Git2: revwalk (head ^base) + merge_base tree diff
    Git2-->>UI: BranchComparison (commits, files, +add/-del, diffExcerpt, compareWebUrl)

    UI->>IPC: ai_generate_pr_draft(repoPath, baseRef, headRef, template)
    IPC->>Sidecar: POST /v1/chat/completions (TITLE + Markdown sections)
    Sidecar-->>UI: GeneratedPrDraft (title, bodyMarkdown)
```

### Algoritmo `compare_branches` (`crates/infra-git/src/query_git2.rs`)
1. **Resolución de referencias:** resuelve `base_ref` y `head_ref` (ramas locales, `origin/<branch>` o OIDs) a commits `git2::Commit` y calcula su ancestro común con `repo.merge_base(base, head)`.
2. **Commits exclusivos (`base..head`):** recorre `revwalk` con `Sort::TOPOLOGICAL | Sort::TIME`, `push(head)` y `hide(base)` (hasta 200 commits exclusivos).
3. **Diff semántico de 3 puntos (`merge_base...head`):** ejecuta `diff_tree_to_tree` entre el árbol del `merge_base` (igualando la semántica de Pull Request de GitHub/GitLab) y el árbol de `head_commit`, contabilizando archivos modificados, `+total_additions`, `-total_deletions` y construyendo un `diff_excerpt` compacto de hasta `4,500` caracteres libre de ruido binario.

### Prompt y Parser Resiliente (`crates/infra-ai/src/openai_client.rs`)
- **`build_pr_draft_prompts`:** adapta las instrucciones del `system` prompt al `PrChangeKind` elegido (*Feature*, *Fix*, *Hotfix*, *Update* o *Custom*), inyecta hasta 25 commits, 30 archivos con métricas `+/-` y `3,200` caracteres de `diff_excerpt`, y exige preservar intactos todos los encabezados `## ...` y listas `- [ ]` de la plantilla en el idioma configurado (`AiOutputLanguage`: **Español `ES`** o **English `EN`**).
- **`parse_pr_draft_ai_reply`:** extrae `TITLE: ...` (o `TÍTULO: ...`), separa `---`, elimina cercas externas accidentales ```` ```markdown ```` sin tocar bloques de código internos (ej. ```` ```rust ````) y sintetiza un título de respaldo limpio si un modelo pequeño (`0.5B`) omite el encabezado `TITLE:`.

---

## 3. Normalización de Remotos y Enlaces Directos de Creación de PR / MR

`normalize_remote_web_url` (`crates/domain/src/pull_request.rs`) limpia credenciales embebidas, puertos SSH personalizados (`ssh://git@host:2222/...`), sintaxis SCP (`git@host:org/repo.git`) y sufijos `.git`, descartando rutas locales (`file://` o `/path`). Sobre esa base, `build_new_pr_web_url` construye el enlace exacto del proveedor:

| Proveedor Detectado | Patrón de URL Directa Generada |
| :--- | :--- |
| **GitHub Cloud / Enterprise** | `https://<host>/<org>/<repo>/compare/<base>...<head>?expand=1` |
| **GitLab Cloud / Self-Hosted** | `https://<host>/<group>/<repo>/-/merge_requests/new?merge_request[source_branch]=<head>&merge_request[target_branch]=<base>` |
| **Bitbucket Cloud** | `https://<host>/<workspace>/<repo>/pull-requests/new?source=<head>&dest=<base>` |

Al pulsar **Abrir PR en Navegador**, GitLoom copia automáticamente el Markdown redactado al portapapeles e invoca `open_external_url` (validando estrictamente esquemas `https://` / `http://` sin caracteres de control antes de delegar a `open` en macOS, `rundll32` en Windows o `xdg-open` en Linux).

---

## 4. Contratos Tauri IPC (`SPEC-008`)

| Comando IPC | Tipo | Parámetros | Retorno | Propósito |
| :--- | :---: | :--- | :--- | :--- |
| `list_pr_templates` | Query | `{ repoPath? }` | `PrTemplate[]` | Lista plantillas descubiertas del repo + 4 estándar + custom del usuario. |
| `save_custom_pr_template` | Command | `{ template, repoPath? }` | `PrTemplate[]` | Crea o actualiza una plantilla personalizada en `config.json` bloqueando IDs reservados. |
| `delete_custom_pr_template` | Command | `{ templateId, repoPath? }` | `PrTemplate[]` | Elimina una plantilla personalizada y devuelve el catálogo actualizado. |
| `compare_pr_branches` | Query | `{ repoPath, baseRef, headRef }` | `BranchComparison` | Calcula commits exclusivos, archivos `+add/-del`, extracto de diff y `compareWebUrl`. |
| `ai_generate_pr_draft` | Async Cmd | `{ repoPath, baseRef, headRef, template }` | `GeneratedPrDraft` | Despierta el Sidecar local y redacta título + Markdown respetando la plantilla. |
| `open_external_url` | Command | `{ url }` | `void` | Abre de forma segura la URL `http(s)` de creación de PR/MR en el navegador del sistema. |

---

## 5. Matriz de Trazabilidad y Auditoría (`SPEC-008`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-032` | `CHANGE-036` | Modelos `PrTemplate`/`BranchComparison`, 4 plantillas estándar, autodetección `.github`/`.gitlab`, `compare_branches` con `git2`, `PullRequestSlice` y normalizador de URLs web | `anvil_run_harness` (`cargo test --offline`) | ✅ |
| `TASK-033` | `CHANGE-038` | `AiAssistantPort::generate_pr_draft`, prompts/parser resiliente en `crates/infra-ai` y comandos Tauri IPC + cliente TypeScript (`ipc.ts`) | `anvil_run_harness` (`cargo test --offline && pnpm build`) | ✅ |
| `TASK-034` | `CHANGE-040` | `PullRequestModal.tsx` (botón `PR` + menú contextual de rama + `✨ IA` + `ES\|EN`), `PrTemplatesManagerSection.tsx` en `SettingsModal.tsx` y `open_external_url` | `anvil_run_harness` (`cargo check` + `cargo test` + `pnpm build`) | ✅ |
| `TASK-035` | `CHANGE-041` | Documentación técnica `etapa-8-pr-templates-ia.md`, actualización de `README.md` raíz y cierre formal de `SPEC-008` | `anvil_run_harness` (`cargo test --offline && pnpm build`) | ✅ |
