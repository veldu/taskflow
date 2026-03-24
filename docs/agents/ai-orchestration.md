# AI Orchestration

Guía para tocar el flujo de IA local sin romper el contrato actual.

## Componentes principales

- Engine MLX:
  [`backend/app/engine/mlx_engine.py`](../../backend/app/engine/mlx_engine.py)
- Prompts:
  [`backend/app/engine/prompts.py`](../../backend/app/engine/prompts.py)
- Tool schemas:
  [`backend/app/schemas/tools.py`](../../backend/app/schemas/tools.py)
- Orchestrator:
  [`backend/app/services/orchestrator.py`](../../backend/app/services/orchestrator.py)
- Tool handlers:
  [`backend/app/services/orchestrator_handlers.py`](../../backend/app/services/orchestrator_handlers.py)
- Endpoint de entrada:
  [`backend/app/api/ai_input.py`](../../backend/app/api/ai_input.py)

## Flujo actual

1. El frontend envía un prompt, el workspace activo y opcionalmente un widget enfocado.
2. El backend recupera un historial corto de `ChatHistory`.
3. El orquestador construye el system prompt con contexto de widgets y schema de tools.
4. MLX genera texto.
5. El backend valida la salida como lista de tool calls.
6. Si falla la validación, hay un reintento de self-correction.
7. Se ejecutan mutaciones seguras contra la base de datos.
8. El endpoint devuelve `mutations` para aplicarlas en el store frontend.

## Reglas que ya existen en código

- La inferencia bloqueante se aísla con `asyncio.to_thread()`.
- El engine mantiene modelo cargado con TTL.
- El orquestador usa fuzzy match para resolver widgets nombrados por el usuario.
- Si la confianza cae por debajo del umbral, se aborta la acción por seguridad.
- Si hay widget enfocado y la tool no trae destino, el backend puede inyectar ese `focused_widget_id` como fallback defensivo.

## Fuzzy match actual

Implementado en `AIOrchestrator._fuzzy_match()`:

- compara contra `Widget.name`
- compara también contra `Widget.config.content` en notas
- usa `rapidfuzz.fuzz.WRatio`
- umbral por defecto: `70.0`

Si vas a tocar esto, mantén la seguridad por encima de la agresividad.

## Contrato IA -> frontend

El endpoint devuelve:

- `status`
- `mutations`
- `error_message` opcional

Cada mutación contiene:

- `operation`
- `widget_id`
- `patch`

El frontend aplica esto en:
[`frontend/src/store/workspaceAIOperations.ts`](../../frontend/src/store/workspaceAIOperations.ts)

Si cambias nombres de operaciones o forma del `patch`, debes actualizar ese archivo.

## Widgets que la IA conoce hoy

Según schemas y handlers actuales, la IA ya interactúa con:

- notas
- kanban
- checklist
- clock

Pero no todos tienen el mismo nivel de soporte funcional. Antes de ampliar tools, revisa handlers y stores consumidores.

## Referencias adicionales

- Documento histórico de modelo:
  [`docs/backend/engine/models.md`](../backend/engine/models.md)

Ese documento contiene contexto útil, pero puede no reflejar exactamente el modelo o tuning final en uso. Confirmar siempre con `mlx_engine.py`.
