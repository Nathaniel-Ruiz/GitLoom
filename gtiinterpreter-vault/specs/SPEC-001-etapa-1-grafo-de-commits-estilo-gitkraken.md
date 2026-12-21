---
id: SPEC-001
title: Etapa 1 — Grafo de Commits estilo GitKraken
status: completed
version: 1.0.0
author: Architect Brain
assignedBrain: architect
dependencies: []
acceptanceCriteria:
  - >-
    El motor de grafos en crates/domain/src/graph.rs emite conector superior
    (hasIncoming) y mantiene continuidad de color en carriles lineales, forks y
    merges sin cortes visuales.
  - >-
    La UI muestra una columna izquierda dedicada para badges de ramas locales,
    remotas y tags (con íconos diferenciados, check en HEAD y contador +N cuando
    hay múltiples refs) conectados mediante línea horizontal al nodo
    correspondiente.
  - >-
    Cada nodo de commit renderiza las iniciales del autor dentro de un avatar
    circular del color del carril, con curvas redondeadas a 90° estilo GitKraken
    y barra vertical de color separando grafo y descripción.
  - >-
    El grafo soporta scroll horizontal independiente cuando hay múltiples ramas
    paralelas y virtual scrolling fluido para repositorios con 2,000+ commits
    sin degradar el frame rate.
  - >-
    Todos los tests unitarios de dominio (cargo test) y el build de frontend
    (pnpm build) pasan sin errores ni warnings.
tags:
  - etapa-1
  - graph
  - domain
  - ui
---
## Objetivo
Evolucionar el grafo de commits v1 de **GitLoom** hacia una visualización de alta legibilidad estilo **GitKraken**, manteniendo la separación estricta entre cálculo puro en `crates/domain` y renderizado en `apps/desktop/src/features/graph/`.

## Arquitectura Hexagonal & Contratos
- **Dominio (`crates/domain/src/graph.rs`):**
  - Extender `GraphRow` con `has_incoming: bool` (indica si una línea vertical llega desde la fila superior al nodo actual) y asegurar consistencia de `color_index` en merges/forks.
  - Mantener 0 dependencias de I/O o UI en `domain`.
- **Frontend (`apps/desktop/src/features/graph/`):**
  - Dividir la vista en 3 sub-columnas alineadas por fila:
    1. **Columna de Refs (izquierda):** badges tintados según el `colorIndex` del carril, íconos diferenciados (local/remoto/tag), `✓` en HEAD y chip `+N`.
    2. **Canvas SVG del Grafo (centro, con scroll horizontal opcional):** líneas guía horizontales desde el badge al nodo, conectores verticales superiores (`hasIncoming`), codos redondeados a 90° (`Q`/`A` SVG path) para `mergeIn` y `toParent`, y nodos circulares con iniciales del autor (`SM`, `AL`, `JR`).
    3. **Columna de Descripción (derecha):** separador vertical del color del carril, franja tintada sutil en HEAD/selección, mensaje truncado, timestamp relativo y SHA corto.
  - Implementar **virtual scrolling** en el contenedor de filas (altura fija `34px`) para renderizar solo la ventana visible + overscan.

## Restricciones
- Respetar el tema oscuro (`color-scheme: dark`) y accesibilidad por teclado/ARIA.
- No introducir librerías pesadas de grafos; mantener renderizado SVG ligero y determinista.
