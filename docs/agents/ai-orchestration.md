# AI Orchestration

Guía para tocar el flujo de IA sin romper el contrato actual.

## Componentes principales

- Capa LLM neutral por rol:
  [`backend/app/llm/service.py`](../../backend/app/llm/service.py)
- Tipos y resultados LLM:
  [`backend/app/llm/types.py`](../../backend/app/llm/types.py)
- Protocolo de proveedor:
  [`backend/app/llm/provider.py`](../../backend/app/llm/provider.py)
- Adaptador MLX por defecto:
  [`backend/app/llm/providers/mlx.py`](../../backend/app/llm/providers/mlx.py)
- Adaptador cloud OpenAI-compatible:
  [`backend/app/llm/providers/openai_compatible.py`](../../backend/app/llm/providers/openai_compatible.py)
- Settings de ejecución IA:
  [`backend/app/features/settings/service.py`](../../backend/app/features/settings/service.py)
- Flujo spotlight sobre workspace existente:
- Prompts:
  [`backend/app/engine/prompts.py`](../../backend/app/engine/prompts.py)
- Tool schemas:
  [`backend/app/schemas/tools.py`](../../backend/app/schemas/tools.py)
- `CreateWidgetTool` acepta `initial_columns` para `kanban`, de forma que el LLM pueda crear la estructura inicial sin depender de IDs posteriores.
- Orchestrator:
  [`backend/app/features/orchestrator/service.py`](../../backend/app/features/orchestrator/service.py)
- Tool handlers:
  [`backend/app/features/orchestrator/handlers.py`](../../backend/app/features/orchestrator/handlers.py)
- Endpoint de entrada:
  [`backend/app/features/orchestrator/api.py`](../../backend/app/features/orchestrator/api.py)
- Flujo `Create With AI` para crear un workspace nuevo:
  [`backend/app/features/workspace_creation/api.py`](../../backend/app/features/workspace_creation/api.py)
  [`backend/app/features/workspace_creation/__init__.py`](../../backend/app/features/workspace_creation/__init__.py)
  [`backend/app/features/workspace_creation/flow.py`](../../backend/app/features/workspace_creation/flow.py)
  [`backend/app/features/workspace_creation/draft.py`](../../backend/app/features/workspace_creation/draft.py)
  [`backend/app/features/workspace_creation/baseline.py`](../../backend/app/features/workspace_creation/baseline.py)
  [`backend/app/features/workspace_creation/enrichment.py`](../../backend/app/features/workspace_creation/enrichment.py)
  [`backend/app/features/workspace_creation/builder.py`](../../backend/app/features/workspace_creation/builder.py)
  [`backend/app/schemas/workspace_creation.py`](../../backend/app/schemas/workspace_creation.py)

## Flujo spotlight actual

1. El frontend envía un prompt, el workspace activo y opcionalmente un widget enfocado.
   Si existe timezone configurada en el perfil local, también la envía para que backend construya contexto temporal real.
2. El backend recupera un historial corto de `ChatHistory`.
3. El orquestador construye el system prompt con contexto de widgets, schema de tools y contexto temporal
   explícito (`timezone`, fecha local, hora local, weekday e ISO local/UTC) para interpretar bien términos como
   `hoy`, `mañana`, `ayer` o `en una semana`.
   El schema ya no es global fijo:
   se resuelve dinámicamente según `focused_widget_id` para exponer solo global tools seguras
   y las tools contextuales del widget enfocado.
4. La capa LLM resuelve el proveedor/modelo para el rol `spotlight` y genera texto.
5. El backend valida la salida como lista de tool calls.
6. Si falla la validación, hay un reintento de self-correction.
7. Se ejecutan mutaciones seguras contra la base de datos.
8. El endpoint devuelve `mutations` para aplicarlas en el store frontend.

## Flujo `Create With AI`

1. El frontend abre o recupera una `WorkspaceCreationSession`.
2. El backend persiste transcript corto y borrador por capas en `blueprint_draft_json`.
   Ese documento interno ya no es sólo un blueprint:
   contiene `intent_profile`, `strategy_synthesis`, `blueprint` y `freeze_state`.
3. La capa `Interview` habla con el usuario sólo en términos de trabajo, proceso y organización.
   Devuelve `assistant_message`, `intent_patch`, `missing_info` y una señal de si ya se puede sintetizar estrategia.
   Debe comportarse como consultor: diseña la solución al problema planteado y no pregunta al usuario cómo resolver trazabilidad, orden o handoffs.
   Además tiene límite duro de entrevista: como máximo dos follow-ups; al tercer turno del usuario debe pasar a propuesta.
4. Antes de decidir el flujo conversacional, el backend clasifica el último mensaje del usuario con una capa dedicada de intención.
   Esa clasificación decide confirmación de build, cierre de entrevista, petición de cambios y preferencias semilla.
   `Create With AI` intenta usar el rol `create` y, si esa ruta falla, cae automáticamente al rol `spotlight`
   para no bloquear la sesión.
5. Si hay suficiente contexto, la capa `Strategy Synthesis` corre de forma interna y elige uno de ocho arquetipos:
   `software_product`, `discovery_plus_delivery`, `client_pipeline`, `content_creation`, `operations_sop`, `research_project`, `personal_productivity`, `single_execution_flow`.
   El arquetipo se elige por reglas de mapeo ordenadas (primero match gana).
   Si la confianza no supera 0.60 para cualquier arquetipo especializado, el fallback es `single_execution_flow`.
   Ese fallback ya no debe ser silencioso:
   la propuesta visible debe avisar que hubo señales de un arquetipo más específico, pero que se eligió una estructura inicial más simple por falta de certeza.
6. La capa `Blueprint Enricher` corre internamente después de strategy y antes de freeze.
   Ya no es un único paso “todo o nada”: orquesta familias separadas en orden
   `kanban -> checklist -> task_list -> calendar -> notes`.
   Cada familia recibe el mismo `signal packet` determinista derivado del brief
   (idioma dominante, vocabulario de dominio, entidades a mencionar, módulos a referenciar, tono operativo y blacklist genérica).
   Cada familia se valida por separado y tiene un retry inmediato con feedback correctivo.
   Si una familia vuelve a fallar, solo esa familia cae al baseline determinista limpio;
   el resto puede mantenerse enriquecido.
   `notes` tiene prompt propio, ejemplos buenos/malos y guardrails extra contra copy plantilla.
   El `tracker` queda fuera del contenido generado por IA:
   `Create With AI` no debe meter helper copy dentro del widget; si se propone un tracker, se crea neutro.
7. La capa `Freeze / Validate` convierte esa estrategia en el único blueprint que el builder puede consumir,
   rellena defaults y decide si la propuesta ya está lista para build.
   Usa un merge de éxitos parciales + fallbacks por familia, no un booleano global de enrich.
8. Cuando la sesión queda `ready_to_build`, el mensaje visible para el usuario ya es una propuesta estructural humana.
   El endpoint de mensajes devuelve además `next_action` y `proposal_preview`
   para que frontend reaccione a la decisión backend y enseñe la propuesta real antes del build.
9. El build puede arrancar de dos formas explícitas:
   por confirmación detectada en chat mediante clasificación backend
   o por un CTA directo de UI (`Create Workspace`) que llama a `/build` sin depender de texto libre.
10. El build no usa tools del spotlight:
    ejecuta un builder determinista de alto nivel que crea el workspace y sus widgets en función del blueprint congelado.

## Regla importante de separación

- No mezclar `Create With AI` con el orquestador actual de tools sobre widgets.
- `ChatHistory` sigue perteneciendo al spotlight dentro de un workspace existente.
- La entrevista de `Create With AI` usa su propia persistencia (`WorkspaceCreationSession`) y su propio contrato JSON.
- La conversación no debe construir ni hablar en términos de widgets o schemas internos.
- La entrevista no debe pedir al usuario cómo resolver necesidades ya expresadas como trazabilidad, orden, claridad o velocidad.
  Debe asumir la mejor estructura y pasar a propuesta cuando el brief ya sea suficientemente rico.
- La estrategia vive antes del builder: `Intent -> Strategy -> Blueprint -> Build`.
- El builder sólo puede leer el blueprint congelado de la sesión, no improvisar estrategia.
- Frontend no debe decidir por heurísticas si el usuario quiere construir.
  Esa decisión sale del backend mediante la clasificación de intención y `next_action`.
- Si existe un CTA explícito de confirmación en la UI, ese botón puede llamar a `/build` directamente.
  Ese gesto ya cuenta como confirmación del usuario y no debe simular frases como `start` o `build it`.

## Reglas que ya existen en código

- La interfaz LLM interna ya es asíncrona, devuelve `LLMResult` estructurado y reserva `stream()` para providers cloud.
- El prompt del spotlight permite múltiples tool calls independientes en una sola respuesta JSON cuando la petición del usuario lo justifica.
- Spotlight no debe “editar” widgets existentes mediante `ArchiveWidgetTool + CreateWidgetTool`.
  Si falta contexto seguro para una mutación estructural, backend debe devolver una respuesta útil pidiendo `focus`
  o el nombre exacto del widget, en vez de recrearlo.
- Spotlight mantiene la selección de `tools` conservadora, pero puede ejecutar un segundo paso interno de enriquecimiento
  de contenido para texto editable (`notes`, `task.description`) antes de persistir. Ese paso debe fallar con fallback
  silencioso al contenido original y no alterar la decisión de `tool calling`.
- El provider MLX actual sigue aislando la inferencia bloqueante con `asyncio.to_thread()`.
- El runtime IA ya no es implícitamente MLX-only:
  el backend resuelve `execution_mode=local|cloud` desde settings persistidos.
  `local` usa MLX y `cloud` usa hoy `openai_compatible`.
- El adaptador MLX mantiene un registry por `model_name`, pero solo permite un modelo residente a la vez.
  Antes de cargar otro, descarga el anterior.
- El provider cloud es stateless y no debe cachearse con una API key antigua.
- `Create With AI` libera explícitamente el modelo `create` al terminar cada request para no dejarlo residente en máquinas locales modestas.
- El core ya no debe hablar en términos de `model_path`, sino de roles lógicos: `spotlight` y `create`.
- En local, los modelos MLX siguen pudiendo salir de:
  `TASKFLOW_LLM_SPOTLIGHT_MODEL`
  `TASKFLOW_LLM_CREATE_MODEL`
  y compat legacy temporal:
  `TASKFLOW_MLX_SPOTLIGHT_MODEL`
  `TASKFLOW_MLX_CREATE_MODEL`
  `TASKFLOW_MLX_MODEL`
- En cloud, los modelos por rol, `base_url` y el modo activo salen de SQLite (`AppSetting`), no de env vars.
- La API key cloud no debe viajar al frontend ni persistirse en `localStorage`.
  Vive en keychain del sistema vía `keyring` desde backend.
- Si `execution_mode=cloud` pero la config no está lista, la capa LLM debe lanzar un error estructurado
  `cloud_mode_not_ready` con razón estable (`missing_api_key`, `missing_cloud_config`, `provider_validation_failed`).
- `Create With AI` usa tres prompts IA internos separados del spotlight:
  entrevista (`temperature=0.2`), síntesis estratégica (`temperature=0.15`) y Blueprint Enricher (`temperature=0.35, max_tokens=3072`).
- El Blueprint Enricher ya no envía un schema global único:
  construye prompts por familia y solo inyecta reglas del tipo concreto que está enriqueciendo.
- `Create With AI` no debe generar `focusNote` para `tracker`.
  Ese campo se mantiene compatible a nivel de builder/frontend para configuraciones manuales, pero la IA no lo rellena.
- El fallback ya no es global:
  parse errors, schema errors o `genericity guard` solo degradan la familia afectada.
- Si una familia cae a fallback, backend deja metadata interna en `conversation_state.enrichment_meta`
  para poder reintentarla en una iteración posterior sin exponer nada en el contrato público.
- La edición de context chips (`PATCH /workspace_creation/sessions/:id/context`) recalcula `strategy + enrich + freeze`.
  No dejar la sesión en un estado recalculado pero sin re-enriquecer.
- La revisión granular de `add/remove calendar|tracker|checklist` ya no usa LLM:
  se resuelve con parser determinista multilenguaje y, si no hay match claro, cae al flujo normal de revisión.
- Si la síntesis estratégica no supera el umbral de confianza 0.60 para cualquier arquetipo especializado,
  el fallback es `single_execution_flow`.
- El orquestador usa fuzzy match para resolver widgets nombrados por el usuario.
- Si la confianza cae por debajo del umbral, se aborta la acción por seguridad.
- Si hay widget enfocado y la tool no trae destino, el backend puede inyectar ese `focused_widget_id` como fallback defensivo.
- Spotlight ya no usa una unión monolítica única de tools.
  `backend/app/schemas/tools.py` mantiene un registry por contexto:
  `global`, `focused_notes`, `focused_checklist`, `focused_clock`, `focused_kanban`,
  `focused_task_list`, `focused_tracker`, `focused_calendar`, `focused_workflow_builder`.
- Sin foco, solo se exponen global tools de ciclo de vida del widget:
  `CreateWidgetTool`, `ArchiveWidgetTool`, `RestoreWidgetTool`, `RenameWidgetTool`.
- Con foco, se añaden solo las tools del widget o dominio compartido correspondiente.
  Ejemplos:
  `notes` -> `UpdateNoteContentTool`
  `kanban` -> columnas + config de board + task domain
  `task_list` -> task domain + config de filtros
  `clock` -> cambio de modo + ajustes + start/pause/reset
  `calendar` -> eventos + bloques planificados + config de calendario + time tracking
  `tracker` -> asignación de tarea + time tracking
  `epic_overview` -> `ManageInitiativeTool`
  `workflow_builder` -> config del builder + workflows + estados + transiciones + task types
- En `focused_clock`, `ConfigureClockTool` cambia modo y ajustes (`countdown_duration_minutes`,
  `pomodoro_focus_minutes`, `pomodoro_break_minutes`) y `ControlClockTool` controla `start/pause/reset`.
- En `focused_tracker`, usar `ConfigureTrackerTool` para asignar o limpiar la tarea seleccionada del widget.
  `ManageTaskTimeTool` acepta `play` y `pause` además del contrato previo; en `play` puede omitir `task_id`
  si el tracker ya tiene una tarea asignada en `Widget.config.selectedTaskId`.
- En `focused_calendar`, separar bien dominios:
  `ManageCalendarEventTool` para eventos reales,
  `ManageTaskScheduleBlockTool` para planificar trabajo de una tarea en el calendario,
  y `ManageTaskTimeTool` para registrar trabajo real ya ejecutado.
  Si el usuario da solo hora de inicio, backend debe aplicar una duración segura por defecto para que el bloque o evento no quede invisible.
- En `focused_kanban`, `ConfigureKanbanTool` puede cambiar `taskTypeIds` del board y `completionMode` solo en boards simples.
  Si `config.workflowId` apunta a un workflow reutilizable, los cambios estructurales del flujo (`ManageKanbanColumnTool`,
  `completionMode`) deben rechazarse con error semántico claro y redirigir al `workflow_builder`.
- En `focused_epic_overview`, `ManageInitiativeTool` concentra el CRUD de épicas y la asignación/desasignación de tareas
  existentes mediante `task_ids_to_link` y `task_ids_to_unlink`.
  Las descripciones pueden salir en Markdown desde IA, pero backend las normaliza a rich text HTML antes de persistir.
- En `focused_workflow_builder`, las tools vigentes son:
  `ConfigureWorkflowBuilderTool`, `ManageWorkflowTool`, `ManageWorkflowStateTool`,
  `ManageWorkflowTransitionTool` y `ManageTaskTypeTool`.
  Deben operar sobre workflows reutilizables; los workflows implícitos de simple boards se tratan como read-only aquí.
- En el dominio de tareas, `ManageTaskTool(action="update", completed=true|false)` permite finalizar o reabrir tareas manuales.
  Si el workflow deriva completion desde estados terminales, debe usarse `TransitionTaskTool` hacia un estado/columna `done`.
- Si una tool no pertenece al contexto actual, la validación Pydantic falla antes de ejecutar handlers.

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
- task_list
- tracker
- calendar
- epic_overview
- workflow_builder

Pero no todos tienen el mismo nivel de soporte funcional. Antes de ampliar tools, revisa handlers y stores consumidores.

## Referencias adicionales

- Documento histórico de modelo:
  [`docs/backend/engine/models.md`](../backend/engine/models.md)

Ese documento contiene contexto útil, pero puede no reflejar exactamente el modelo o tuning final en uso. Confirmar siempre con `mlx_engine.py`.
