---
id: TASK-009
title: Hacer paneles redimensionables y agregar atajos de teclado globales
specId: SPEC-003
assignedBrain: developer
status: pending
testCommand: pnpm --dir apps/desktop build
dependencies: []
---
Mejorar ergonomía de escritorio en `apps/desktop/src/App.tsx`:

1. Añadir divisores arrastrables entre **Sidebar ↔ Grafo** y **Grafo ↔ Inspector** usando Pointer Events (`setPointerCapture`) con límites mínimos/máximos seguros y persistencia en `localStorage`.
2. Registrar atajos de teclado globales (`⌘R` / `Ctrl+R` refrescar repo, `⌘F` / `Ctrl+F` enfocar filtro de commits, `⌘B` / `Ctrl+B` abrir modal de nueva rama, `Escape` limpiar búsqueda cuando el input está enfocado).
