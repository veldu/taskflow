# AI Orchestration

Guía para tocar el flujo de IA local sin romper el contrato actual.

## Componentes principales

- Engine MLX compartido:
  [`backend/app/engine/mlx_engine.py`](../../backend/app/engine/mlx_engine.py)
- Flujo spotlight sobre workspace existente:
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
- Flujo `Create With AI` para crear un workspace nuevo:
  [`backend/app/api/workspace_creation.py`](../../backend/app/api/workspace_creation.py)
  [`backend/app/services/workspace_creation_service.py`](../../backend/app/services/workspace_creation_service.py)
  [`backend/app/services/workspace_creation_builder.py`](../../backend/app/services/workspace_creation_builder.py)
  [`backend/app/schemas/workspace_creation.py`](../../backend/app/schemas/workspace_creation.py)

## Flujo spotlight actual

1. El frontend envía un prompt, el workspace activo y opcionalmente un widget enfocado.
2. El backend recupera un historial corto de `ChatHistory`.
3. El orquestador construye el system prompt con contexto de widgets y schema de tools.
4. MLX genera texto.
5. El backend valida la salida como lista de tool calls.
6. Si falla la validación, hay un reintento de self-correction.
7. Se ejecutan mutaciones seguras contra la base de datos.
8. El endpoint devuelve `mutations` para aplicarlas en el store frontend.

## Flujo `Create With AI`

1. El frontend abre o recupera una `WorkspaceCreationSession`.
2. El backend persiste transcript corto y borrador estructurado (`blueprint_draft_json`) en esa sesión.
3. Un prompt conversacional dedicado entrevista al usuario y devuelve JSON estructurado:
   `assistant_message`, `blueprint_patch`, `missing_info`, `readiness`.
4. El backend mergea ese patch sobre el borrador y decide de forma determinista si ya está listo para build.
5. Cuando la sesión está lista, el build no usa tools del spotlight:
   ejecuta un builder determinista de alto nivel que crea el workspace y sus widgets en función del blueprint.

## Regla importante de separación

- No mezclar `Create With AI` con el orquestador actual de tools sobre widgets.
- `ChatHistory` sigue perteneciendo al spotlight dentro de un workspace existente.
- La entrevista de `Create With AI` usa su propia persistencia (`WorkspaceCreationSession`) y su propio contrato JSON.

## Reglas que ya existen en código

- La inferencia bloqueante se aísla con `asyncio.to_thread()`.
- El engine mantiene modelo cargado con TTL y ahora ya no se precalienta en startup:
  la primera interacción real con IA puede ser la que cargue el modelo.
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
