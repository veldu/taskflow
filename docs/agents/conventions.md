# Conventions

Convenciones operativas para implementar cambios en TaskFlow sin romper la coherencia del proyecto.

## Prioridades del repo

1. Mantener el contrato real entre backend, frontend y flujo IA.
2. Favorecer cambios pequeños y locales frente a refactors grandes sin necesidad.
3. Reutilizar helpers, servicios y stores existentes antes de crear nuevas capas.
4. Documentar aquí cualquier patrón nuevo que se vuelva recurrente.

## Convenciones de backend

- La fuente de verdad persiste en SQLite a través de FastAPI y SQLModel.
- Para slices complejos, priorizar organización por feature en `backend/app/features/<feature>/`.
  Si existe una feature ahí, esa carpeta manda sobre cualquier shim legacy en `app/services/` o `app/api/`.
- Si el cambio toca inferencia o proveedores LLM, el core debe depender de `backend/app/llm/` y no importar MLX directamente.
- Si el cambio toca modo de ejecución IA o credenciales cloud, mantener la separación cerrada:
  configuración pública persistida en SQLite (`AppSetting`) y secretos en keychain del sistema vía backend.
- Las mutaciones deben ser atómicas y específicas del recurso.
- En dominio temporal, no parchear `tracked_minutes` desde frontend como fuente de verdad.
  Si una operación cambia tiempo real, debe persistir `TaskTimeEntry` y dejar que backend derive el agregado.
- Compatibilidad mínima efectiva del backend: Python 3.9. Evitar sintaxis de tipos no soportada ahí en runtime, especialmente `A | B`; usar `Optional[...]` o `Union[...]`.
- Cuando se modifica un `Widget`, normalmente también se actualiza `updated_at` mediante `touch_widget()` en
  [`backend/app/services/widget_service.py`](../../backend/app/services/widget_service.py).
- Si un cambio toca kanban, revisar si hay que sincronizar workflow con `kanban_service.sync_board_workflow(...)`.
- Si se archiva o borra un kanban, recordar que solo desaparece la vista.
  El workflow enlazado y sus tareas deben seguir existiendo.
- Si se elimina un workspace, no depender de cascadas implícitas de SQLite:
  borrar explícitamente todas las filas del dominio ligadas por `workspace_id` y también los workflows del workspace con sus estados/transiciones.
- Si introduces edición de workflows, tratar siempre `Workflow` como entidad real e independiente.
  El kanban consume ese workflow por `config.workflowId`; no vuelve a ser su propietario.
- No introducir respuestas API ad hoc si ya existe un shape consumido por frontend.

## Convenciones de frontend

- El estado cliente principal vive en Zustand.
- Los cambios optimistas deben pasar por los stores y helpers existentes.
- La conexión IA (`local | cloud`, modelos cloud, `hasApiKey`, estado de conexión) no pertenece a `useSettingsStore`.
  Debe viajar por backend y vivir en un store separado sin persistir secretos en `localStorage`.
- Si una vista depende de snapshot temporal (`calendar`, tracker persistente, timeline de tarea), reutilizar `useCalendarStore` como caché por `workspace + rango`.
- Si una vista necesita mostrar o editar épicas, reutilizar `useInitiativeStore` como fuente canónica y derivar tareas relacionadas desde `useTaskStore`.
  No crear un store paralelo de `epics` ni duplicar progreso derivado.
- En vistas temporales, distinguir entre datos temporales canónicos y metadatos vivos de tarea.
  `events`, `schedule_blocks` y `time_entries` salen del snapshot temporal; pero si la UI muestra `task_title`, `initiative` o deadlines de tareas, reconciliarlos con `useTaskStore` antes de renderizar para que las ediciones de tarea se reflejen sin recargar el rango.
- No duplicar UX de imputación manual de tiempo entre widgets.
  `Tracker` sirve para sesiones vivas; el log manual y la edición histórica de `TaskTimeEntry` pertenecen al calendario.
- El foco temporal compartido entre widgets debe vivir en `useWorkspaceUIStore` y no en `Widget.config`, salvo que el requisito pida una vista guardada.
- Los modales globales compartidos del workspace (`TaskDetailsModal`, `EpicModal`) también pueden coordinarse desde `useWorkspaceUIStore`
  cuando haga falta transportar contexto transitorio entre vistas o devolver una selección recién creada al origen.
- No degradar el drag del workspace: mantener movimiento inmediato del widget bajo el cursor. No introducir easing, smoothing, springs, interpolación o retrasos visuales en el arrastre salvo petición explícita del usuario.
  Si el drag usa Framer Motion, no subir `dragElastic` por encima de `0` en widgets ni reactivar `dragMomentum`.
- Si una nueva interacción global de teclado afecta al canvas del workspace, centralizar su guarda en una sola capa y bloquearla explícitamente cuando el evento venga de inputs/editables o cuando haya overlays interactivos abiertos.
  Para overlays y popovers que deban congelar la navegación del canvas, usar `data-workspace-keyboard-blocking="true"`.
- Las configuraciones de widgets deben alinearse con los defaults definidos en
  [`frontend/src/store/workspaceStoreUtils.ts`](../../frontend/src/store/workspaceStoreUtils.ts).
- Las páginas documento anidadas deben persistirse por `Page.parent_page_id`.
  No duplicar ese árbol en otro store ni modelarlo como widget.
  El sidebar izquierdo solo debe mostrar páginas raíz;
  la exploración y creación de subdocumentos pertenece al inspector derecho de la `document page`.
- Si cambias el contrato de un widget, actualiza también sus tipos en
  [`frontend/src/types/widget.ts`](../../frontend/src/types/widget.ts).
- El estado de minimizado de un widget pertenece a `layout`, no a `config` ni a `useWorkspaceUIStore`.
  Tratarlo como preferencia persistente del workspace.
- Si la operación viene de IA, revisar su aplicación en
  [`frontend/src/store/workspaceAIOperations.ts`](../../frontend/src/store/workspaceAIOperations.ts).
- En kanban, el board es consumidor del workflow enlazado:
  las columnas visibles se hidratan desde ese workflow y deben tratarse como read-only en la UI del board.
- En esa situación, `config.columns` y `config.columnOrder` deben tratarse como mirror de compatibilidad y persistencia,
  no como fuente primaria para render o filtros.
  La fuente de verdad reactiva es el workflow canónico en `useWorkflowStore`.
- `useKanbanStore` no debe reintroducir una segunda copia canónica de tareas por board.
  Usarlo para operaciones del kanban y fallback de mutaciones, mientras el render sale de `useTaskStore`.
- En kanban compartido, pensar el board como una vista: workflow = ciclo de vida, task type = clasificación, board = subconjunto visible.
  Si se usa `config.taskTypeIds`, las creaciones desde ese board deberían heredar un tipo válido por defecto para no generar tareas invisibles en su propia vista.
- Si hay edición estructural de workflows reutilizables en frontend, preferir el widget `workflow_builder` como fuente de edición.
  El settings del kanban puede enlazar o abrir ese editor, pero no debería crecer como editor principal del dominio.
- Si se crea una tarea fuera de un kanban, no asumir un board implícito.
  Resolver el workflow inicial de forma explícita: `workflow_id` directo si existe, o `TaskType.default_workflow_id` si el flujo de UI parte de un tipo de tarea.
- Si se cambia el `TaskType` de una tarea existente y el nuevo tipo propone otro `default_workflow_id`, la decisión de migrar workflow debe vivir en backend.
  Frontend solo debe reflejar ese resultado y avisar al usuario cuando el guardado vaya a recolocar la tarea en el estado inicial del workflow destino.
- Si se cambia explícitamente el `workflow_id` de una tarea existente, mantener la misma regla.
  Backend decide la recolocación en el workflow destino y frontend no debe intentar conservar o remapear automáticamente el estado previo entre workflows distintos.
- Si una tarea usa un workflow con modo `workflow_terminal`, no persistir ni interpretar `completed` como flag manual desde frontend.
  Backend debe sincronizarlo con el estado actual y la UI debe tratar el toggle como derivado/read-only.
- Si una vista necesita resolver color/nombre/estado/completion de tareas, preferir una definición de workflow derivada desde stores canónicos (`useWorkflowStore` y boards simples vivos del workspace).
  Usar el snapshot `task.workflow` solo como fallback cuando no exista una definición actual en memoria.
- Si un kanban consume un workflow reutilizable, no dejar que ese board redefina reglas de completion del workflow compartido.
  Para shared workflows, la semántica de `completed` debe salir de los estados del workflow, no de `Widget.config.completionMode`.

## Convenciones para widgets

- Todo widget nuevo o modificado debe revisarse en cuatro capas:
  1. tipo TS
  2. defaults frontend
  3. persistencia/backend
  4. soporte IA si aplica
- No asumir que `config` es libre: cada widget tiene una estructura implícita que ya consume la UI.
- Para `calendar`, recordar que un cambio de `view` también implica cambiar el preset de `layout`.
- Para `calendar`, las épicas se representan como milestones all-day derivados de `Initiative.target_date`.
  No convertirlas en `Event` ni en `TaskScheduleBlock`.
- Para notas, `config.content` debe tratarse como HTML persistido.
- Si un widget soporta resize manual, las restricciones por tipo viven en el catálogo frontend.
  La esquina inferior derecha mantiene ancho y alto proporcionales; los handles laterales pueden cambiar un eje cada vez.
  No habilitar resize por defecto en widgets densos (`calendar`, `workflow_builder`, etc.) sin validar antes su degradación visual real.

## Convenciones para IA

- Las tools son el contrato principal entre LLM y backend.
- Si cambias una tool en
  [`backend/app/schemas/tools.py`](../../backend/app/schemas/tools.py),
  revisa también:
  [`backend/app/features/orchestrator/service.py`](../../backend/app/features/orchestrator/service.py)
  y
  [`backend/app/features/orchestrator/handlers.py`](../../backend/app/features/orchestrator/handlers.py).
- Spotlight ya no debe exponer un schema monolítico con todas las tools a la vez.
  La convención vigente es `global tools` siempre visibles +
  `context tools` solo para el `focused_widget_id` resuelto en backend.
- Si quieres más riqueza en texto generado por spotlight, no subas la creatividad global del paso de `tool calling`.
  Usa un segundo paso interno de expansión solo sobre campos ricos editables y con fallback seguro al texto original.
- Cuando un dominio se comparte entre widgets, preferir tools de dominio antes que duplicar acciones por superficie.
  Regla vigente:
  `ManageTaskTool` y `TransitionTaskTool` para `kanban` + `task_list`,
  `ManageKanbanColumnTool` y `ConfigureKanbanTool` solo para settings/estructura del kanban,
  `ConfigureTrackerTool` + `ManageTaskTimeTool` para `tracker`,
  `ManageInitiativeTool` para `epic_overview`,
  `ConfigureWorkflowBuilderTool`, `ManageWorkflowTool`, `ManageWorkflowStateTool`,
  `ManageWorkflowTransitionTool` y `ManageTaskTypeTool` para `workflow_builder`,
  `ManageTaskTimeTool` para `tracker` + `calendar`,
  `ManageTaskScheduleBlockTool` para planificación temporal de tareas en `calendar`.
- Si cambias `operation` o el `patch` devuelto por el backend, actualiza el consumidor frontend.
- Si una mutación IA devuelve entidades de dominio ya existentes en UI (por ejemplo `Task` de kanban/task list),
  devolver el mismo wire shape canónico que exponen los endpoints normales (`workflow`, `column_id`,
  `allowed_transition_state_ids`, etc.), no una versión parcial "solo para la mutación".
  Si no, widgets distintos del mismo dominio se desincronizan aunque SQLite esté correcta.
- Mantener comportamiento seguro por defecto en fuzzy match y resolución de objetivos.
- Si backend devuelve `cloud_mode_not_ready`, frontend debe mostrar error claro o banner global y no degradar
  automáticamente a `local`.
- En `Create With AI`, no volver a un flujo `chat -> blueprint directo`.
  La convención vigente es `Intent -> Strategy -> Blueprint Enrichment -> Build`.
- La capa conversacional de `Create With AI` debe hablar sólo de trabajo, proceso, organización y fuente de verdad.
  No debe pedir al usuario nombres de módulos, widgets, payloads ni campos internos.
- La entrevista de `Create With AI` debe actuar como consultor y no preguntar al usuario cómo resolver problemas ya declarados
  como trazabilidad, orden, claridad o handoffs.
  Si el brief ya es rico, debe proponer pronto.
- El nombre del workspace no debe bloquear la propuesta ni el build-ready state.
  Si el usuario no da un nombre explícito, backend debe generar uno corto y razonable a partir del contexto.
- `Create With AI` tiene un límite conversacional explícito:
  como máximo dos follow-ups antes de forzar propuesta estructural en backend.
- El arquetipo organizativo pertenece a la `Strategy Layer`, no al builder ni al enricher.
  El builder sólo materializa un blueprint ya congelado.
  Si ese blueprint trae un kanban con lifecycle estructurado, el builder debe materializar también
  un reusable workflow enlazado al board (`config.workflowId`) para que el flujo siga siendo editable
  desde `workflow_builder` y el resto de vistas filtre por el `workflow_id` real.
  En `software_product`, preferir además un lifecycle más guiado (por ejemplo review/testing y descarte explícito)
  con transiciones más estrictas que un board totalmente abierto, y reflejar esas reglas en la nota guía base.
  Los ocho arquetipos actuales son: `software_product`, `discovery_plus_delivery`, `client_pipeline`,
  `content_creation`, `operations_sop`, `research_project`, `personal_productivity`, `single_execution_flow`.
  Se seleccionan por reglas de mapeo ordenadas; el fallback es `single_execution_flow` si la confianza no supera 0.60.
- El `Blueprint Enricher` corre internamente entre strategy y freeze. No debe exponerse como paso conversacional.
  Si falla, el workspace se crea con el contenido base hardcoded sin que el usuario lo note.
  Los módulos base persistibles no deben contener marcadores internos tipo `[REWRITE]`.
  Al editar context chips, recalcular `strategy + enrich + freeze` completos.
- `Create With AI` solo debe rellenar contenido que el usuario pueda editar de forma equivalente en la UI final.
  Regla concreta hoy: no generar helper copy dentro de `tracker` (`focusNote`) desde IA.
- El prompt del enricher solo debe incluir las reglas y esquemas de los tipos de widget que realmente están en el blueprint.
  No pasar la enciclopedia completa de widgets si el arquetipo solo usa kanban y notes.
- Las decisiones conversacionales de control (`confirm_build`, `close_context`, `request_changes`, preferencias semilla)
  deben resolverse en backend mediante clasificación de intención, no con listas de frases en frontend.
- Si `Create With AI` necesita reaccionar a un mensaje del usuario, frontend debe leer `next_action` devuelto por backend
  y no reinterpretar el texto por su cuenta.
- Si `Create With AI` necesita mostrar una pregunta central, una propuesta resumida o un banco de contexto editable,
  esa capa también debe venir estructurada desde backend (`presentation`, `context_chips`, `proposal_preview` si aplica).
  Frontend no debe deducir chips ni proposal copy parseando mensajes libres.
- La síntesis visible de `Create With AI` debe filtrar muletillas conversacionales y evitar duplicar la misma señal
  entre `headline`, `supporting_lines` y `context_chips`.
  Si backend no tiene una señal distinta y fiable, debe omitirla en lugar de rellenarla con una copia del objetivo.
- Si el usuario edita o elimina una chip de contexto en `Create With AI`, esa mutación debe ir por un endpoint backend
  específico de contexto de sesión y devolver la sesión ya recalculada.
- Si la síntesis estratégica no tiene suficiente certeza para un arquetipo especializado (confianza < 0.60),
  el fallback es `single_execution_flow`.
  Pero no debe degradar en silencio:
  la propuesta y/o supporting copy visible deben dejar claro que había señales de un arquetipo más específico
  y que se está empezando por una estructura simple por falta de confianza.
- Si un cambio altera el borrador persistido de `WorkspaceCreationSession`, mantener compatibilidad con sesiones legacy normalizándolas en memoria siempre que sea posible.

## Checklist por tipo de cambio

### Si cambias un endpoint

- Revisar schema de entrada y salida.
- Revisar servicio backend asociado.
- Revisar consumidores frontend.
- Revisar tests del área si existen.

### Si cambias un modelo o contrato persistido

- Revisar impacto en servicios.
- Revisar serialización y schemas.
- Revisar consumers frontend.
- Revisar bootstrap o compatibilidad con datos existentes.
- Si el cambio afecta al dominio temporal, revisar además unicidad/solapes de `TaskTimeEntry` y el recálculo de `tracked_minutes`.

### Si añades o cambias un widget

- Actualizar catálogo visual si corresponde.
- Actualizar defaults de nombre, layout y config.
- Verificar render del widget en el canvas.
- Verificar persistencia.
- Verificar si IA debe soportarlo o ignorarlo explícitamente.

### Si cambias el flujo de IA

- Revisar prompt builder.
- Revisar schema de tools.
- Revisar handlers.
- Revisar aplicación de mutaciones en frontend.
- Revisar tests de orquestación.

## Alertas reales del estado actual

- `task_list` ya puede entrar en spotlight mediante tools contextuales,
  pero sigue compartiendo dominio con `kanban`; no reintroducir un CRUD paralelo de tareas solo para esa vista.
- El contenido de notas vive en HTML, no en Markdown persistido.
- `Create With AI` ahora tiene ocho arquetipos. Si se añade lógica que dependa de los arquetipos disponibles
  (frontend, tests, chips), actualizar también `SUPPORTED_STRATEGY_PATTERNS` y `ARCHETYPE_LABELS` en `backend/app/features/workspace_creation/draft.py`
  y `WorkspaceCreationStrategyPattern` en `workspace_creation.py`.
- El Blueprint Enricher es una llamada IA adicional en el flujo de creation: añade latencia al paso de strategy synthesis.
  Es aceptable porque solo corre una vez por sesión. No introducir llamadas al enricher fuera de ese punto.
- Parte de la documentación histórica sigue siendo útil como contexto, pero no debe tomarse como contrato vigente.

## Regla de cierre

Si un cambio introduce una nueva convención que vaya a repetirse, anótala aquí en la misma tarea.
