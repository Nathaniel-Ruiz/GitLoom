# AGENTS.md — Directivas de Agentes para Anvil (v2)

Bienvenido al repositorio. Este proyecto opera bajo **Spec-Driven Development (SDD)** con Arquitectura Hexagonal estricta.

## 🧠 Flujo de Trabajo Obligatorio para Agentes

1. **Lectura de Contexto:**
   - Antes de implementar cualquier cambio, lee la especificación correspondiente en `gtiinterpreter-vault/specs/` y la tarea en `gtiinterpreter-vault/tasks/`.
   - Asume el rol del cerebro asignado en `gtiinterpreter-vault/brains/`.

2. **Aprobación Obligatoria entre Tareas:**
   - **REGLA ESTRICTA:** Al finalizar cada tarea (`TASK-XXX`), debes validar los tipos/tests, registrar el `CHANGE-XXX.md`, marcar la tarea como `completed`, **actualizar el Dashboard Kanban en `gtiinterpreter-vault/README.md`** y **DETENERTE a esperar la aprobación explícita del usuario** antes de comenzar la siguiente tarea.

3. **Mantenimiento Continuo del Dashboard (`gtiinterpreter-vault/README.md`):**
   - El archivo `gtiinterpreter-vault/README.md` es la fuente única de verdad visual y mapa de navegación del proyecto.
   - **REGLA OBLIGATORIA AL GENERAR SPECS, TASKS O CHANGES:**
     - **Al crear o modificar una Especificación (`SPEC-XXX.md`):** Actualizar inmediatamente la sección **"2. Índice de Especificaciones Técnicas (`specs/`)"** en `gtiinterpreter-vault/README.md` con el ID, título, estado (`approved`, `in_progress`, `completed`), cerebro asignado y dependencias.
     - **Al crear o modificar Tareas (`TASK-XXX.md`):** Registrar la tarea inmediatamente en el **"1. Tablero Kanban de Tareas"** (en la columna `📥 Pendiente (Backlog)` o según su estado) y en la tabla **"4. Matriz de Trazabilidad y Tareas (`tasks/`)"** en `gtiinterpreter-vault/README.md`.
     - **Al finalizar una Tarea y generar un ChangeSet (`CHANGE-XXX.md`):** Mover la tarea a la columna `✅ Completado` en el Tablero Kanban, marcarla como `completed` en la Matriz de Trazabilidad y registrar el cambio en **"5. Historial de Cambios Auditados (`changes/`)"** en `gtiinterpreter-vault/README.md`.

4. **Arquitectura Hexagonal (Ports & Adapters):**
   - **Dominio (`src/domain/`):** Nunca debe importar dependencias de infraestructura o librerías de I/O (excepto validadores puros como `zod`).
   - **Aplicación (`src/application/`):** Contiene la lógica de negocio en casos de uso y define interfaces (`ports/in` y `ports/out`).
   - **Infraestructura (`src/infrastructure/`):** Implementa los adaptadores de salida (`LocalVaultRepository`, `LocalProcessRunner`, `LLMProviderFactory`).
   - **Interfaces (`src/interfaces/`):** Adaptadores de entrada (CLI con `commander` y Servidor MCP con `@modelcontextprotocol/sdk`).

5. **Protocolos Estándar:**
   - Todo tool y recurso MCP debe seguir la especificación oficial `@modelcontextprotocol/sdk` con prefijo `anvil_` y URIs `anvil://`.
   - La capa LLM debe comunicarse usando la especificación estándar **OpenAI Chat Completions**.

6. **Validación en Bucle Cerrado:**
   - Ejecuta siempre las pruebas y chequeo de tipos tras realizar cambios.
   - Registra cualquier cambio significativo en `gtiinterpreter-vault/changes/`.
