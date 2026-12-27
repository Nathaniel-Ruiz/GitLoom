# Etapa 3 — File Watcher Automático, Layout Redimensionable y Diff Avanzado (`SPEC-003`)

Documento de cierre técnico, contratos Event-Driven/UI y auditoría de trazabilidad correspondiente a la **Etapa 3** de **GitLoom**.

---

## 1. Arquitectura Event-Driven del File Watcher (`apps/desktop/src-tauri/src/watcher.rs`)

`RepoWatcherManager` mantiene un único `notify::RecommendedWatcher` activo asociado al repositorio abierto actualmente:

- **Ciclo de vida:** al invocar `open_repository`, si el path canónico cambió, el watcher anterior se descarta limpiamente (cerrando su canal `mpsc` y terminando su hilo de debounce) antes de iniciar el nuevo.
- **Filtrado anti-bucle (`is_relevant_event` / `is_relevant_path`):**
  - Solo procesa mutaciones reales del sistema de archivos (`EventKind::Create`, `Modify`, `Remove`), ignorando lecturas (`EventKind::Access`) para que `git2` nunca provoque bucles de refresco.
  - Excluye directorios pesados de compilación (`node_modules/`, `target/`) y rutas internas ruidosas de Git (`.git/objects`, `.git/logs`, `.git/hooks`, `.git/info` y archivos transitorios `*.lock`).
  - Conserva cambios significativos en el árbol de trabajo y referencias clave (`.git/HEAD`, `.git/index`, `.git/refs/**`).
- **Debounce y Evento Tauri:**
  - Agrupa ráfagas de escritura en una ventana de **`300ms`** (con tope máximo de 1s ante escrituras continuas) y emite el evento Tauri:
    ```json
    { "event": "repo:changed", "payload": { "repoPath": "/abs/path/to/repo" } }
    ```
- **Consumo en React (`App.tsx` + `ipc.ts`):**
  - `gitApi.onRepoChanged` escucha `repo:changed`; si coincide con el repositorio activo y no hay una mutación propia en curso (`!busyRef.current`), actualiza `RepoSnapshot` (y el diff del archivo seleccionado en Working Tree) en segundo plano sin activar spinners ni interrumpir la escritura del usuario.

---

## 2. Paneles Redimensionables y Persistencia (`PaneResizer.tsx` + `App.tsx`)

- **Componente `PaneResizer`:** utiliza Pointer Events (`setPointerCapture` / `releasePointerCapture`), `role="separator"` con `aria-orientation="vertical"`, soporte de teclado (`ArrowLeft`, `ArrowRight`, `Home`, `End`, `Shift` para saltos de `32px`) y doble clic para restaurar el ancho original.
- **Claves de `localStorage`:**
  - `gitloom.sidebarWidth`: ancho del Sidebar izquierdo (`default: 240px`, rango `180px–420px`).
  - `gitloom.inspectorWidth`: ancho del Inspector derecho (`default: 450px`, rango `320px–760px`).
  - `gitloom.diffViewMode`: modo del visor de diffs (`"unified"` | `"split"`).

### Tabla Oficial de Atajos de Teclado
| Atajo (macOS / Win·Linux) | Contexto | Acción |
| :--- | :--- | :--- |
| `⌘R` / `Ctrl + R` | Global (sin modal abierto) | Refresca el snapshot del repositorio activo (previene recarga del WebView). |
| `⌘F` / `Ctrl + F` | Global (sin modal abierto) | Enfoca y selecciona el buscador/filtro de commits. |
| `⌘B` / `Ctrl + B` | Global (sin modal abierto) | Abre el modal `<dialog>` para crear una nueva rama. |
| `⌘ + Enter` / `Ctrl + Enter` | Caja de mensaje en `StagingPanel` | Ejecuta Commit (o Amend si está activo). |
| `Escape` | Input de filtro / Menú contextual / `<dialog>` | Limpia/desenfoca el filtro o cierra el menú/modal activo. |

---

## 3. Motor de Diff Avanzado (`DiffViewer.tsx` + `diffUtils.ts`)

1. **Archivos Colapsables y Auto-Collapse:**
   - Implementado con `<details>` / `<summary>` nativos y botón global **`Expand all` / `Collapse all`** con `aria-expanded` sincronizado cuando el diff contiene múltiples archivos.
   - `shouldAutoCollapseFile` auto-colapsa lockfiles (`Cargo.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `bun.lock`, `poetry.lock`, `uv.lock`), bundles minificados (`*.min.js`, `*.min.css`, `*.map`) y diffs extensos (`>400` líneas en commits multi-archivo o `>1200` líneas individuales), difiriendo el montaje de filas DOM hasta que el usuario expanda el archivo.
2. **Vista *Unified* vs *Split (Side-by-Side)*:**
   - `pairHunkLines` alinea bloques consecutivos de líneas eliminadas (`left`) y agregadas (`right`) dentro de cada hunk, mostrando líneas de contexto en ambas columnas y preservando `Stage hunk` / `Unstage hunk` en la cabecera de cada hunk.
3. **Resaltado de Sintaxis Ligero:**
   - `tokenizeCodeLine` tokeniza en una sola pasada (con corte de seguridad a `500` caracteres por línea) keywords, strings, comentarios, números y tipos para `.rs`, `.ts/.tsx/.js/.jsx`, `.json`, `.toml/.yaml`, `.css` y `.md` sin añadir dependencias pesadas al bundle.

---

## 4. Matriz de Trazabilidad y Auditoría (`SPEC-003`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-008` | `CHANGE-011` | `RepoWatcherManager` con `notify` (300ms debounce) + test unitario + `repo:changed` en UI | `anvil_run_harness` + `cargo test -p gitloom-desktop` | ✅ |
| `TASK-009` | `CHANGE-012` | `PaneResizer.tsx` con persistencia en `localStorage` y atajos globales (`⌘R`, `⌘F`, `⌘B`, `Esc`) | `anvil_run_harness` (`exitCode: 0`) | ✅ |
| `TASK-010` | `CHANGE-013` | Archivos colapsables + auto-collapse de lockfiles, modo *Split* y syntax highlighting ligero | `anvil_run_harness` (`exitCode: 0`) | ✅ |
| `TASK-016` | `CHANGE-014` | Documentación técnica de Etapa 3, roadmap y cierre de `SPEC-003` | `anvil_run_harness` | ✅ |
