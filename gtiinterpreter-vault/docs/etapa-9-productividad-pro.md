# Etapa 9 — Productividad Pro (`↶ Undo` vía Reflog, Estadísticas + Limpieza de Ramas y Command Palette `⌘K` · `SPEC-009`)

Documento de cierre técnico, contratos CQRS, algoritmos de análisis de historial e inspección ancestral con `git2`, catálogo de comandos de `⌘K` y auditoría de trazabilidad correspondiente a la **Etapa 9** de **GitLoom**.

---

## 1. Arquitectura General de las 3 Herramientas de Productividad

Las tres capacidades de la Etapa 9 fueron diseñadas con **cero sobrecarga en reposo**: no mantienen hilos ni procesos residentes adicionales, calculando el estado bajo demanda con `git2` en milisegundos al abrir cada panel.

```mermaid
flowchart LR
    Toolbar["Top Toolbar / Atajo Global ⌘K"] --> UndoUI["ReflogUndoModal.tsx (Undo)"]
    Toolbar --> InsightsUI["RepoInsightsModal.tsx (Insights)"]
    Toolbar --> PaletteUI["CommandPalette.tsx (⌘K / Ctrl+K)"]

    UndoUI -->|"get_reflog"| Git2Reflog["Git2QueryAdapter::list_reflog (HEAD)"]
    UndoUI -->|"reset_to_commit"| CliReset["GitCliCommandAdapter::reset (--soft/--mixed/--hard)"]

    InsightsUI -->|"get_repo_insights"| Git2Insights["Git2QueryAdapter::compute_repo_insights"]
    InsightsUI -->|"delete_merged_branches"| CliBranchDel["GitCliCommandAdapter::delete_local_branch (-d)"]

    PaletteUI -->|"Ejecución en 1 tecla"| Actions["Acciones · Ramas · Temas · Perfiles · Repos"]
```

---

## 2. `↶ Undo` Seguro vía Git Reflog (`TASK-036` · `CHANGE-042`)

### Dominio y Lectura CQRS
- **`ReflogEntry` y `parse_reflog_action_and_message` (`crates/domain/src/model.rs`):** separa líneas crudas del reflog de Git (ej. `"commit (amend): fix typo"`, `"reset: moving to HEAD@{1}"`, `"checkout: moving from main to feat/ui"`) en `(action, message)` tipados y listos para UI.
- **`Git2QueryAdapter::list_reflog` (`crates/infra-git/src/query_git2.rs`):** inspecciona `repo.reflog("HEAD")` extrayendo `index` (`HEAD@{i}`), `old_oid`, `new_oid`, `short_new_oid` (7 caracteres), `action`, `message`, `committer_name` y `timestamp`.

### Seguridad y Restauración en `ReflogUndoModal.tsx`
- **3 estrategias explícitas:**
  1. **`Soft (--soft)` — Recomendado:** mueve `HEAD` al punto elegido y conserva todos los cambios posteriores listos en *Staged* (cero riesgo de pérdida de código).
  2. **`Mixed (--mixed)`:** mueve `HEAD` y conserva los archivos modificados sin stagear en el árbol de trabajo.
  3. **`Hard (--hard)`:** restaura el árbol exacto del estado seleccionado descartando cambios locales.
- **Guardia de confirmación en 2 pasos:** cuando existen cambios locales sin guardar (`pendingCount > 0`) o el usuario elige `Hard`, el modal muestra un aviso contextual y exige confirmación explícita antes de invocar `reset_to_commit`.
- **Tarjeta rápida `HEAD@{0} → HEAD@{1}`:** permite revertir la última operación en un clic, además de restaurar cualquier entrada previa (incluidos commits huérfanos tras un `reset --hard` accidental).

---

## 3. Estadísticas del Repositorio (Heatmap SVG) & Limpieza de Ramas (`TASK-037` · `CHANGE-043`)

### Algoritmo `compute_repo_insights` (`crates/infra-git/src/query_git2.rs`)
1. **Resolución automática de rama base:** prioriza la rama solicitada (`GitPreferences.defaultBranchName`), con *fallback* ordenado a `main` → `master` → `develop` → `trunk` → `HEAD`.
2. **Actividad diaria sin dependencias externas (`unix_epoch_to_ymd`):** convierte `commit.time().seconds() + offset_minutes * 60` a fecha calendario ISO `"YYYY-MM-DD"` mediante el algoritmo civil puro de Howard Hinnant ($O(1)$ en `crates/domain/src/model.rs`), respetando el huso horario del autor.
3. **Top Contribuidores y Archivos Frecuentes (*Hot Files*):**
   - Agrupa autores por email normalizado en minúsculas (top 10).
   - En los últimos 150 commits no-merge ejecuta `repo.diff_tree_to_tree(parent_tree, tree, None)` iterando únicamente `diff.deltas()`, lo que compara OIDs de árboles Git **sin descomprimir blobs** (`< 5 ms`) para obtener los 8 archivos más tocados.
4. **Detección segura de ramas locales ya fusionadas (`merged_branches`):**
   - Evalúa todas las ramas locales excluyendo siempre `HEAD` actual, la rama base comparada y nombres troncales protegidos (`main`, `master`, `develop`, `trunk`).
   - Marca una rama como fusionada si `tip_oid == base_oid || repo.graph_descendant_of(base_oid, tip_oid)`.
5. **Limpieza con `git branch -d` (`BranchesSlice::delete_merged_branches`):**
   - Ejecuta exclusivamente borrado seguro `-d` (nunca `-D` en limpieza por lote) registrando cada comando en **`>_ Procesos` (`⌘J`)** y devolviendo `BatchDeleteBranchesResult { deleted, failed }`.

### Visualización en `RepoInsightsModal.tsx`
- **Heatmap SVG de 20 semanas:** cuadrícula alineada Domingo–Sábado con encabezados mensuales, etiquetas de día, 5 niveles de intensidad adaptables a los temas **Oscuro**, **Gris** y **Claro**, y `<title>` nativo por celda (`YYYY-MM-DD · N commits`).
- **Tarjetas KPI + Ranking de Autores + Archivos Frecuentes + Selector de limpieza en lote.**

---

## 4. Command Palette Universal `⌘K` / `Ctrl+K` (`TASK-038` · `CHANGE-044`)

Construida en `apps/desktop/src/features/palette/CommandPalette.tsx` sobre `<dialog>` nativo:
- **Accesibilidad y compatibilidad WebKit/WKWebView:**
  - `closedby="any"` declarativo acompañado de fallback de puntero por coordenadas (`getBoundingClientRect`) para cierre *light-dismiss* al hacer clic en el backdrop en Safari/WKWebView.
  - Patrón `role="combobox"` + `aria-activedescendant` + `scrollIntoView({ block: "nearest" })`.
  - Protección IME en `Enter` (`e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229`) para teclados con composición de caracteres.
- **Catálogo Dinámico Indexado (`App.tsx`):**
  - **Acciones:** *Preparar PR (`✨ IA`)*, *Undo / Reflog*, *Estadísticas & Limpieza de Ramas*, *Refresh (`⌘R`)*, *Fetch*, *Pull*, *Push*, *Create Branch (`⌘B`)*, *Stash*, *`✨ AI Commit`*, *Publish / Remotes*, *Purge History*, *Consola de Procesos (`⌘J`)*, *Open / Init Repository* y acceso directo a las 5 pestañas de *Configuración (`⌘,`)*.
  - **Ramas:** checkout inmediato de ramas locales y remotas.
  - **Temas:** cambio en vivo entre **Oscuro**, **Gris** y **Claro**.
  - **Perfiles Git** (asignación de identidad por repositorio) y **Repositorios Recientes**.

---

## 5. Contratos Tauri IPC (`SPEC-009`)

| Comando IPC | Tipo | Parámetros | Retorno | Propósito |
| :--- | :---: | :--- | :--- | :--- |
| `get_reflog` | Query | `{ repoPath, limit? }` | `ReflogEntry[]` | Lee los últimos movimientos de `HEAD` desde el reflog local. |
| `get_repo_insights` | Query | `{ repoPath, baseBranch?, maxCommits? }` | `RepoInsights` | Calcula actividad diaria, top autores, archivos calientes y ramas fusionadas. |
| `delete_local_branch` | Command | `{ repoPath, branchName, force? }` | `CommandOutput` | Elimina una rama local (`git branch -d` por defecto), bloqueando ramas principales. |
| `delete_merged_branches` | Command | `{ repoPath, branchNames }` | `BatchDeleteBranchesResult` | Limpia en lote ramas locales ya fusionadas usando `git branch -d`. |

---

## 6. Matriz de Trazabilidad y Auditoría (`SPEC-009`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-036` | `CHANGE-042` | `ReflogEntry`, `Git2QueryAdapter::list_reflog`, `CommitsSlice::list_reflog`, IPC `get_reflog`, `ReflogUndoModal.tsx` y test `reflog_list_and_safe_undo_roundtrip` | `anvil_run_harness` (`41/41` tests Rust + `pnpm build` 0 warnings) | ✅ |
| `TASK-037` | `CHANGE-043` | `RepoInsights`, `unix_epoch_to_ymd`, `compute_repo_insights`, `delete_local_branch` / `delete_merged_branches`, `RepoInsightsModal.tsx` (Heatmap SVG) y test de integración | `anvil_run_harness` (`43/43` tests Rust + `pnpm build` 0 warnings) | ✅ |
| `TASK-038` | `CHANGE-044` | `CommandPalette.tsx` (`⌘K` / `Ctrl+K`), light-dismiss WebKit, navegación teclado/IME, indexación global en `App.tsx` y `manualChunks` en `vite.config.ts` | `anvil_run_harness` (`43/43` tests Rust + `pnpm build` 0 warnings) | ✅ |
| `TASK-039` | `CHANGE-045` | Documentación técnica `etapa-9-productividad-pro.md`, actualización de `README.md` raíz y cierre formal de `SPEC-009` | `anvil_run_harness` (`cargo test --offline && pnpm build`) | ✅ |
