# Backend Architecture

Guía operativa para backend, persistencia y contratos API.

## Patrón general

El backend es un sidecar local en FastAPI con SQLite y SQLModel. La fuente de verdad persiste aquí; el frontend refleja y optimiza la UX, pero no sustituye la persistencia.

## Organización actual del backend

- El repo está evolucionando hacia una estructura backend orientada por feature.
- Los slices con más lógica interna ya no viven principalmente en `app/services/`, sino en `app/features/`.
- La capa de acceso a modelos ya no debe depender directamente de MLX desde el core.
  La fuente de verdad para proveedores/modelos está en `app/llm/`.
- Hoy las dos features verticales claras son:
  [`backend/app/features/orchestrator/`](../../backend/app/features/orchestrator)
  y
  [`backend/app/features/workspace_creation/`](../../backend/app/features/workspace_creation)
- `app/features/settings/` ya existe como slice propio para configuración global de conexión IA.
  La fuente de verdad del modo `local | cloud` y de los modelos cloud vive ahí.
- `app/services/` sigue existiendo para dominios más pequeños y para algunos shims de compatibilidad.
- `app/api/` también conserva shims mínimos en algunos casos, pero los routers reales de esas features viven junto a la feature.

## Modelado actual

Archivo principal:
[`backend/app/db/models.py`](../../backend/app/db/models.py)

Entidades relevantes hoy:

- `Workspace`
- `Widget`
- `ChatHistory`
- `Workflow`
- `WorkflowState`
- `WorkflowTransition`
- `TaskType`
- `Task`
- `Initiative`
- `Event`
- `TaskTimeEntry`
- `TaskScheduleBlock`
- `KanbanTask`
- `WorkspaceCreationSession` — persiste sesiones de `Create With AI` con `messages_json`, `blueprint_draft_json`
  (contiene `intent_profile`, `strategy_synthesis`, `blueprint`, `freeze_state`, `conversation_state`)
  y `missing_info_json`
  Nota: `conversation_state` ahora puede incluir `enrichment_meta` interno para saber qué familias del enrich
  quedaron en `success | retry_success | fallback` y cuáles merecen retry diferido. No exponerlo en el envelope público.
- `AppSetting` — tabla key/value para configuración global persistente del backend.
  Hoy guarda especialmente el modo de ejecución IA (`local | cloud`) y la configuración cloud no secreta.
  La API key no vive aquí: se guarda fuera de SQLite mediante keychain del sistema.

Nota práctica de workflows:

- Siguen coexistiendo workflows implícitos de boards kanban y workflows reutilizables explícitos.
- Los implícitos se sincronizan desde `kanban_service.sync_board_workflow(...)`.
- El CRUD dedicado de workflows debe tratar esos implícitos como read-only para no desalinear board config y persistencia relacional.
- Los workflows reutilizables nuevos nacen ya con estados base para que puedan editarse o conectarse después sin quedar vacíos.
- `TaskType` ya existe como entidad propia con `default_workflow_id`.
- `Task.due_date` se mantiene en DB/API por compatibilidad, pero en producto significa `deadline` puro.
  No ocupa slot horario en el calendario.
- `Task.initiative_id` vincula la tarea con una única `Initiative` opcional.
- `tracked_minutes` sigue persistido en `Task`, pero ahora debe tratarse como cache derivada de `TaskTimeEntry`.
- `TaskTimeEntry` representa trabajo real.
  Regla cerrada: solo puede haber una entrada abierta por workspace y no se permiten solapes entre entradas del mismo workspace.
- `TaskScheduleBlock` representa tiempo planificado.
  Puede solaparse con otros bloques y con eventos.
- `Event` representa un evento del calendario que no se completa.
- `Initiative` es el dominio estratégico 1:N sobre tareas; en UI puede etiquetarse como `Epic`.
- Un board kanban puede seguir siendo local/implícito o apuntar a un workflow reutilizable explícito, y además filtrar la vista por `config.taskTypeIds`.
- Ojo con esa diferencia: el workflow define estados/transiciones; el board define también el subconjunto visible de tareas.
- La creación global de tareas ya puede resolverse fuera del kanban.
  Si llega `workflow_id`, manda ese valor; si no, backend puede derivarlo desde `TaskType.default_workflow_id`.
  Si tampoco hay tipo con workflow por defecto, backend garantiza un workflow reutilizable de sistema `Simple Tasks` por workspace y usa ese fallback.
- Los boards kanban simples siguen teniendo workflow implícito propio (`board.id`).
  `TaskList` puede crear tareas ahí explícitamente, pero el fallback global para usuarios sin kanban visible no depende de un widget concreto sino de `Simple Tasks`.
- El borrado de un workspace debe limpiar explícitamente todo su dominio (`tasks`, `task types`, `events`, `initiatives`,
  `time entries`, `schedule blocks`, `widgets`, `chat history`, `legacy kanban tasks`, `workflows` y sus `states/transitions`,
  además de `workspace_creation_sessions` ligadas a ese workspace).
  No confiar en cascadas implícitas de SQLite para esto.
- Al archivar un kanban simple, no dejar workflows implícitos huérfanos:
  si nadie los referencia (`Task.workflow_id` / `TaskType.default_workflow_id`), se eliminan junto al board;
  si todavía hay referencias, se conservan como workflow reutilizable desacoplado para no romper tareas existentes.
- Si el kanban archivado estaba enlazado a un workflow reutilizable (`config.workflowId`), archivar el board no debe borrar ese workflow.
- Al editar una tarea existente, backend también es quien decide si un cambio de `TaskType` debe migrar la tarea:
  si el nuevo tipo trae `default_workflow_id` distinto del workflow actual, la tarea se recoloca en el estado inicial del nuevo workflow.
- La regla de `completed` también debe salir de backend:
  en workflows `manual`, persiste el booleano editable; en workflows `workflow_terminal`, backend lo sincroniza desde la categoría del estado actual (`done` o no).
- En workflows reutilizables/compartidos, el `completion_mode` no debe depender de qué kanban los consuma.
  Debe derivarse del propio workflow: si existe algún estado `done`, el workflow se trata como `workflow_terminal`; si no, cae en `manual`.
- Las operaciones de tarea sobre workflows reutilizables no deben depender de resolver un widget kanban concreto por `task.workflow_id`; en shared workflows la tarea vive en el workflow, no en un único board.
- Compatibilidad Python real del backend: hoy corre con Python 3.9 del `venv`. No usar anotaciones PEP 604 como `str | None` en módulos importados por FastAPI/Uvicorn, porque ya ha roto varios chats con el error:
  `TypeError: unsupported operand type(s) for |: 'type' and 'NoneType'`

## Patrón híbrido real

- `Workspace` y `Widget` son entidades base.
- `Widget.layout` y `Widget.config` se guardan como JSON.
- Kanban y tareas tienen tablas relacionales propias para el dominio vivo.
- Notas persisten su contenido HTML dentro de `Widget.config.content`.

Esto se parece a la visión híbrida original del proyecto, pero debe leerse desde el código actual, no desde prompts antiguos.

## Endpoints importantes

- Workspaces:
  [`backend/app/api/workspaces.py`](../../backend/app/api/workspaces.py)
- Widgets:
  [`backend/app/api/widgets.py`](../../backend/app/api/widgets.py)
- Kanban:
  [`backend/app/api/kanban.py`](../../backend/app/api/kanban.py)
- Tasks:
  [`backend/app/api/tasks.py`](../../backend/app/api/tasks.py)
- Temporal/calendar:
  [`backend/app/api/temporal.py`](../../backend/app/api/temporal.py)
- Workflows:
  [`backend/app/api/workflows.py`](../../backend/app/api/workflows.py)
- Task Types:
  [`backend/app/api/task_types.py`](../../backend/app/api/task_types.py)
- IA/spotlight:
  [`backend/app/features/orchestrator/api.py`](../../backend/app/features/orchestrator/api.py)
- Create With AI:
  [`backend/app/features/workspace_creation/api.py`](../../backend/app/features/workspace_creation/api.py)
- Settings IA:
  [`backend/app/features/settings/api.py`](../../backend/app/features/settings/api.py)

## Regla clave de mutación

Priorizar mutaciones atómicas y acotadas:

- `PATCH /workspaces/:id`
- `PATCH /widgets/:id`
- `PATCH /widgets/:id/config`
- `PATCH /widgets/:id/layout`
- endpoints concretos de kanban y tareas

Evitar rediseñar el flujo hacia escrituras masivas del árbol completo salvo que la tarea lo exija de forma explícita.

## Servicios importantes

- Workspaces:
  [`backend/app/services/workspace_service.py`](../../backend/app/services/workspace_service.py)
- Widgets:
  [`backend/app/services/widget_service.py`](../../backend/app/services/widget_service.py)
- Ciclo de vida de widgets:
  [`backend/app/services/widget_lifecycle.py`](../../backend/app/services/widget_lifecycle.py)
- Kanban:
  [`backend/app/services/kanban_service.py`](../../backend/app/services/kanban_service.py)
- Temporal/calendar:
  [`backend/app/services/temporal_service.py`](../../backend/app/services/temporal_service.py)
- Capa LLM neutral y routing por rol:
  [`backend/app/llm/service.py`](../../backend/app/llm/service.py)
- Adaptador MLX por defecto:
  [`backend/app/llm/providers/mlx.py`](../../backend/app/llm/providers/mlx.py)
- Adaptador cloud OpenAI-compatible:
  [`backend/app/llm/providers/openai_compatible.py`](../../backend/app/llm/providers/openai_compatible.py)
- Configuración global IA y secretos:
  [`backend/app/features/settings/service.py`](../../backend/app/features/settings/service.py)
  [`backend/app/features/settings/secrets.py`](../../backend/app/features/settings/secrets.py)
- Orquestación IA:
  [`backend/app/features/orchestrator/service.py`](../../backend/app/features/orchestrator/service.py)
- Create With AI (orquestación, interview, strategy, enricher, freeze):
  [`backend/app/features/workspace_creation/__init__.py`](../../backend/app/features/workspace_creation/__init__.py)
- Split interno de `Create With AI`:
  [`backend/app/features/workspace_creation/flow.py`](../../backend/app/features/workspace_creation/flow.py)
  [`backend/app/features/workspace_creation/draft.py`](../../backend/app/features/workspace_creation/draft.py)
  [`backend/app/features/workspace_creation/strategy.py`](../../backend/app/features/workspace_creation/strategy.py)
  [`backend/app/features/workspace_creation/baseline.py`](../../backend/app/features/workspace_creation/baseline.py)
  [`backend/app/features/workspace_creation/enrichment.py`](../../backend/app/features/workspace_creation/enrichment.py)
  [`backend/app/features/workspace_creation/notes.py`](../../backend/app/features/workspace_creation/notes.py)
  [`backend/app/features/workspace_creation/preview.py`](../../backend/app/features/workspace_creation/preview.py)
  [`backend/app/features/workspace_creation/context_patches.py`](../../backend/app/features/workspace_creation/context_patches.py)
- Create With AI (builder determinista de widgets desde blueprint):
  [`backend/app/features/workspace_creation/builder.py`](../../backend/app/features/workspace_creation/builder.py)
- MLX registry y routing por modelo:
  [`backend/app/engine/mlx_engine.py`](../../backend/app/engine/mlx_engine.py)
  Nota: ese módulo queda como shim de compatibilidad. El core no debe importarlo; la fuente de verdad nueva es `app/llm/`.

## Create With AI backend notes

- El builder sigue siendo determinista y solo consume el blueprint congelado.
- El enrich visible ya no se resuelve con un único bloque global:
  `features/workspace_creation/__init__.py` orquesta familias por tipo de módulo y hace merge parcial de resultados.
- El baseline determinista debe ser presentable por sí solo.
  Si una familia falla tras retry, esa familia cae al baseline limpio y el resto del blueprint puede seguir enriquecido.
- `notes` tiene baseline y prompt propios; no debe copiar el `workspace_goal` casi literal ni usar siempre los mismos headings.
- `tracker` no debe recibir helper copy generado por IA.
  Si el blueprint incluye tracker, debe salir neutro salvo que en el futuro exista una acción explícita y editable equivalente en UI.
- Al recalcular por context chips o por nueva propuesta, backend debe volver a ejecutar `strategy + enrich + freeze` completos.

## Criterios al tocar backend

- Mantener tipado fuerte con SQLModel/Pydantic.
- No inventar nuevos contratos si ya existe schema o servicio.
- Si cambias una respuesta API consumida por frontend, revisa el store o el consumidor correspondiente.
- Si cambias modelo persistido, revisa bootstrap, tests y compatibilidad con datos existentes.
- Si tocas settings de IA, mantener esta separación:
  configuración pública persistida en SQLite;
  secretos fuera de SQLite en keychain del sistema.
- Si el modo activo es `cloud` pero falta key o config, backend debe conservar ese modo y reflejar estado
  `incomplete` en vez de degradar silenciosamente a `local`.
- Para el dominio temporal, priorizar mutaciones atómicas por recurso y recalcular `tracked_minutes` dentro de la misma transacción lógica.
