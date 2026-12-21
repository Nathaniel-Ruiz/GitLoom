# Etapa 1 — Grafo de Commits estilo GitKraken (`SPEC-001`)

Documento de cierre técnico y auditoría de trazabilidad correspondiente a la **Etapa 1** de **GitLoom**.

---

## 1. Contrato del Motor de Grafos (`crates/domain/src/graph.rs`)

El cálculo de carriles, colores y aristas vive **100% en la capa de Dominio** (cero dependencias de I/O, `git2` o UI) y recibe commits ordenados topológicamente (`git2::Sort::TOPOLOGICAL | Sort::TIME`, más reciente primero).

### Estructuras de Datos (JSON `camelCase`)
```rust
pub enum GraphEdgeKind {
    PassThrough, // Línea vertical continua que cruza la fila sin tocar el nodo actual
    ToParent,    // Conecta el nodo actual hacia abajo con el carril de cada padre
    MergeIn,     // Conecta un carril superior secundario que converge al nodo actual
}

pub struct GraphEdge {
    pub from_lane: usize,
    pub to_lane: usize,
    pub color_index: usize,
    pub kind: GraphEdgeKind,
}

pub struct GraphRow {
    pub commit: CommitSummary,
    pub lane: usize,
    pub color_index: usize,
    pub has_incoming: bool, // true si existe un conector vertical desde la fila superior
    pub edges: Vec<GraphEdge>,
}

pub struct CommitGraph {
    pub rows: Vec<GraphRow>,
    pub max_lanes: usize,
}
```

### Reglas de Continuidad Visual
- **Punta de rama (tip / HEAD):** `hasIncoming = false`, genera solo arista `ToParent` hacia abajo.
- **Commit intermedio:** `hasIncoming = true` y al menos un `ToParent`, conectando el nodo arriba y abajo sin huecos.
- **Commit raíz (root):** `hasIncoming = true` y `parents.is_empty()`, cerrando el carril en el nodo sin colita inferior.
- **Merges y forks paralelos:** los carriles secundarios convergen con `MergeIn` preservando su `colorIndex` hasta entrar en el ancestro común.

---

## 2. Diseño de la UI (`apps/desktop/src/features/graph/CommitGraphView.tsx`)

La vista se estructura en **3 columnas alineadas por fila (`ROW_HEIGHT = 34px`)**:

1. **Columna `Branch / Tag` (`196px` fija):**
   - Badges tintados dinámicamente con `color-mix()` según el `colorIndex` del carril.
   - Check (`✓`) en la rama `HEAD`, íconos diferenciados (`Laptop` local, `Cloud` remoto, `Tag` etiqueta), agrupación automática cuando rama local y remota coinciden (ej. `dev` + `origin/dev`), contador `+N` para refs adicionales y línea conectora horizontal hacia el nodo.
2. **Columna `Graph` (SVG ligero + scroll horizontal independiente):**
   - Ancho completo dinámico `max(64, 36 + (maxLanes - 1) * 24)`, acotado visualmente a `240px`.
   - Codos redondeados a 90° (`buildElbowPath` con radio `8px`) para `mergeIn` y `toParent`.
   - Nodos circulares (`r = 10px`) con halo oscuro `#0d1117`, iniciales del autor centradas de alto contraste y aro claro en commits de merge.
   - Si el grafo supera `240px`, se activa una barra horizontal sincronizada exclusiva del grafo + soporte de rueda lateral / `Shift + Wheel` sin desalinear las columnas laterales.
3. **Columna `Commit` (`flex-1`):**
   - Barra vertical de `3px` con el color del carril separando grafo y descripción.
   - Franja tintada sutil en `HEAD` y fila seleccionada, mensaje truncado, fecha relativa y SHA corto.

### Virtual Scrolling
- Contenedor vertical con medición dinámica vía `ResizeObserver`, ventana visible calculada por `Math.floor(commitScrollTop / 34)` y `OVERSCAN = 12` filas arriba y abajo.
- La fila `WIP` (Working Tree) permanece fija al inicio del scroll; al cambiar el filtro de búsqueda, `scrollTop` se reinicia a `0` automáticamente.

---

## 3. Matriz de Trazabilidad y Auditoría (`SPEC-001`)

| Tarea | ChangeSet | Alcance | Verificación | Estado |
| :--- | :--- | :--- | :--- | :---: |
| `TASK-001` | `CHANGE-001` | `has_incoming` en `domain/src/graph.rs` + 3 tests unitarios + `types.ts` | `cargo test --offline -p domain` (3/3) | ✅ |
| `TASK-002` | `CHANGE-002` | Rediseño estilo GitKraken (refs, línea guía, avatares, codos 90°, barra de color) | `pnpm --dir apps/desktop build` | ✅ |
| `TASK-003` | `CHANGE-003` | Virtual scrolling (`34px`, overscan 12) + scroll horizontal independiente | `anvil_run_harness` (`exitCode: 0`) | ✅ |
| `TASK-014` | `CHANGE-004` | Documentación técnica de Etapa 1, roadmap y cierre de `SPEC-001` | `anvil_run_harness` | ✅ |
