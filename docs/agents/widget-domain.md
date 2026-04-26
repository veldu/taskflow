# Widget Domain

Catálogo operativo de widgets y contratos útiles para no improvisar estructuras.

## Fuente de verdad

- Catálogo visual:
  [`frontend/src/lib/widgetCatalog.ts`](../../frontend/src/lib/widgetCatalog.ts)
- Tipos TS:
  [`frontend/src/types/widget.ts`](../../frontend/src/types/widget.ts)
- Modelo persistido:
  [`backend/app/db/models.py`](../../backend/app/db/models.py)

## Widgets soportados hoy

### `notes`

- Nombre visual: `Notes`
- Uso: edición de notas enriquecidas
- Persistencia principal: `Widget.config.content`
- Formato esperado: HTML de TipTap
- La IA puede crear, renombrar, archivar/restaurar y editar contenido
- Resize manual permitido.
  Mínimo algo menor que el tamaño por defecto; puede crecer tanto en ancho como en alto.

### `kanban`

- Nombre visual: `Kanban`
- Uso: tablero con columnas y tareas
- Config principal: `columnOrder`, `columns`, `tagCatalog`, `completionMode`, `workflowId`, `taskTypeIds`
- También puede apuntar a un workflow reutilizable con `config.workflowId`.
  En ese modo, `columnOrder` y `columns` funcionan como espejo local derivado del workflow compartido, no como editor fuente.
- `taskTypeIds` permite que el board funcione como vista filtrada sobre un mismo workflow compartido sin mezclar todas las tareas.
- Dominio vivo relacionado: tareas y workflow
- En kanban simple creado desde tools con solo títulos de columnas, el nombre `Done` no debe inferir por sí solo `kind: done`;
  por defecto queda como estado no terminal para evitar autocompletado accidental.
- Si un workflow/blueprint trae explícitamente un estado `kind/category: done`, el board debe usar `completionMode: workflow_terminal`
  para que las tareas se completen al transicionar a ese estado.
- La IA puede operar sobre columnas y tareas según los handlers actuales
- Resize manual permitido con matiz importante:
  el alto puede crecer o bajar y eso sólo cambia la altura visible del board;
  el ancho mantiene columnas de `280px` y puede crecer libremente, pero el mínimo sigue siendo el tamaño actual del widget.

### `checklist`

- Nombre visual: `Checklist`
- Config principal: `items`, `showTodayTasks`
- Aparece en catálogo y tools de ciclo de vida del widget
- `Create With AI` ya lo usa activamente en varios arquetipos:
  `Release Checklist` en `software_product`, `SOP Checklist` en `operations_sop`, `Research Checklist` en `research_project`.
  El Blueprint Enricher puede sobreescribir sus ítems con contenido específico del dominio del usuario.
- Antes de ampliar soporte IA de spotlight específico (editar ítems, marcar completados), revisar si ya hay handlers dedicados.
- Resize manual permitido en ancho y alto.
  El tamaño mínimo coincide con el actual.

### `clock`

- Nombre visual: `Clock`
- Config principal: modo, countdown, stopwatch y pomodoro
- En modo `current_time`, debe respetar la timezone del perfil de usuario en frontend.
  Los modos de duración (`countdown`, `stopwatch`, `pomodoro`) siguen midiendo tiempo absoluto y no deben reinterpretarse por timezone.
- Hoy parece estar soportado sobre todo como widget de UI y ciclo de vida básico
- Resize manual permitido.
  El tamaño actual es el mínimo y, a diferencia del resto, el display principal sí escala visualmente al crecer el widget.

### `task_list`

- Nombre visual: `Task List`
- Config principal: `filters`, `sort`
- Valores canónicos de `filters.completion`: `all | open | completed`
- Valores canónicos de `filters.date`: `all | overdue | today | this_week | unscheduled`
- Hoy ya puede filtrar por workflow, task type, state type, exact state, tags y fecha, y además actuar como punto de creación global de tareas.
- También soporta ya filtro por épica (`initiativeIds`) y foco efímero por épica compartido con el resto del workspace.
- La cabecera visual está pensada como una barra compacta: búsqueda, botón de filtros, botón de crear y selector de orden.
- El orden soportado hoy es por `deadline` o por `creation date`.
- Regla UX importante: `state type` es filtro global (`pending | active | done | cancelled`), pero `exact state` pertenece a un workflow concreto.
  No tratar nombres como `To Do` o `Review` como facetas globales entre workflows distintos.
  En `TaskList`, `exact state` solo debe ofrecerse cuando hay exactamente un workflow seleccionado.
- El create global ya no depende sólo de elegir un workflow explícito:
  puede resolver destino por `TaskType.default_workflow_id`, por foco/filtro único activo, por kanban simple único o por el workflow reutilizable de sistema `Simple Tasks`.
- La creación desde `TaskList` abre el modal de edición en modo creación con un draft local; no depende del quick create embebido anterior.
- Si la vista está filtrada o enfocada a una sola épica, la creación debe heredar esa épica por defecto.
- Los kanban simples (`workflowId == null`) pueden aparecer como destinos explícitos de creación desde `TaskList`, usando su workflow implícito (`board.id`).
- Ya existe en frontend, catálogo y spotlight contextual
- Las acciones de tarea asociadas deben tratarse como dominio compartido con `kanban`, no como CRUD paralelo
- Resize manual permitido en ancho y alto.
  El tamaño mínimo coincide con el actual; al variar el ancho debe comprimirse sobre todo la barra de búsqueda y el título de las tarjetas, no rehacer el layout interno entero.

### `tracker`

- Nombre visual: `Tracker`
- Uso: seleccionar una tarea activa, iniciar/parar seguimiento real y registrar tiempo manual
- Estado persistente real: `TaskTimeEntry` abierto en backend
- `Widget.config` no guarda la sesión viva, pero sí puede persistir `selectedTaskId` como tarea asignada al widget
- La sesión viva sigue viniendo de `TaskTimeEntry` activo en backend; cuando existe, manda sobre la selección persistida
- `Widget.config.focusNote` puede persistir copy auxiliar generado por `Create With AI`
- La tarjeta muestra `tracked_minutes` de la tarea como agregado derivado
- Spotlight contextual puede asignar/desasignar una tarea al tracker y lanzar `play/pause` sobre la entrada activa
- Integración con épicas: sólo ligera.
  Puede mostrar la épica de la tarea activa y abrir `EpicModal`, pero no se convierte en superficie principal de gestión.
- No resizable manualmente.

### `calendar`

- Nombre visual: `Calendar`
- Uso: ver `events`, `deadlines`, `planned` y `tracked` en un mismo widget temporal
- Config principal: `view`, `focusDate`, `timelineZoom`, `visibleLayers`, `filters`, `showWeekends`
- `timelineZoom` sólo afecta a las vistas horarias y su rango frontend vigente es `0.5` a `3`.
- Vistas soportadas: `day`, `three_day`, `week`, `month`
- `deadlines` se muestran como marcadores/chips de día, nunca como bloque horario
- `epics` también puede aparecer como layer visual propia:
  se renderiza desde frontend como milestone/all-day marker por `target_date`, nunca como bloque horario ni como `Event`.
- `events`, `TaskScheduleBlock` y `TaskTimeEntry` se consumen desde el snapshot agregado backend
- La creación/edición manual vive en frontend; soporte IA de spotlight para este widget queda fuera de esta iteración
- `Create With AI` ya lo usa en arquetipos concretos:
  en `content_creation` aparece como `Editorial Calendar` con `initial_view: "month"` y `visible_layers: ["events","deadlines","planned"]`;
  en cualquier arquetipo con `needs_planning: true` aparece como `Planning Calendar` con vista `week`.
  El Blueprint Enricher puede ajustar `initial_view` y `visible_layers` según el dominio del usuario.
- No resizable manualmente.

### `workflow_builder`

- Nombre visual: `Workflow Builder`
- Uso: editar workflows reutilizables y tipos de tarea del workspace
- Config principal: `selectedWorkflowId`
- Es el editor fuente de workflows reutilizables en UI.
  El kanban compartido debe tratar esos workflows como datos consumidos, no como algo que se edita estructuralmente desde el board.
- Spotlight contextual puede seleccionar workflow en el builder y operar sobre:
  workflows reutilizables, estados, transiciones y task types.
  Los workflows implícitos de simple boards deben tratarse como read-only en este widget.
- La preview del workflow es read-only y hoy se apoya en un grid lógico derivado de las transiciones.
  No tratarla como canvas libre ni como fuente de edición directa.
- No resizable manualmente.

### `epic_overview`

- Nombre visual: `Epics`
- Uso: vista resumida de épicas (`Initiative`) y acceso al modal global de edición
- Config principal: `showCompleted`
- Dominio vivo relacionado: `Initiative` + asignación de `Task.initiative_id`
- En producto debe leerse como `Epic`, pero el contrato técnico sigue usando `initiative_id`
- Spotlight contextual puede crear, editar y borrar épicas, además de asignar o desasignar tareas existentes
- La descripción de épica sigue el mismo contrato de rich text HTML que ya usan tareas y notas enriquecidas
- Resize manual permitido en ancho y alto.

## Alertas importantes

- El catálogo frontend y el schema de tools IA no están completamente alineados: `task_list` existe en frontend, pero no en `backend/app/schemas/tools.py`.
- No todos los widgets usan el mismo formato de `config`.
- En notas, el contenido persistido es HTML aunque algunos prompts históricos hablen de Markdown.
- El estado de minimizado no vive en `config`.
  Debe persistirse como parte de `layout` (`minimized`, `minimizedAt`) porque pertenece a la disposición del workspace.
- En temporal domain, `due_date` sigue en el wire shape de tareas pero debe leerse como `Deadline` en UI.
- En producto, `Initiative` debe leerse como `Epic`.
  Mantener `initiative_id` y endpoints actuales como contrato técnico interno hasta una fase posterior.

## Regla de implementación

Cuando añadas o modifiques un widget, revisa siempre estas cuatro capas:

1. tipos frontend
2. catálogo/render frontend
3. persistencia/backend
4. soporte IA si el widget debe responder a spotlight
