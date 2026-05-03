# Frontend Architecture

Guía rápida para tocar frontend sin romper el flujo real del proyecto.

## Patrón principal

El frontend usa Zustand como capa principal de estado cliente. No asumir React Query ni un store global distinto salvo que el código nuevo lo introduzca de forma deliberada.

La UI trabaja con:

- workspaces cargados en memoria
- widgets anidados dentro de cada workspace
- caches auxiliares para kanban y tareas
- persistencia optimista hacia el backend

## Shell y navegación

- El shell principal en `MainLayout` ya no vive sólo como "canvas + sidebar".
  Ahora existen tres vistas top-level:
  `home` como launcher de arranque
  `create_with_ai` como flujo conversacional previo a crear un workspace
  y
  `workspace` como canvas operativo.
- La `AIInputBar` del workspace ya es colapsable desde `TitleBar`.
  Si se abre un overlay modal que la solaparía visualmente, puede ocultarse temporalmente y restaurarse al cerrar respetando el estado manual previo del usuario.
- `home` no es un workspace ni un pseudo-widget:
  es una vista de shell para abrir, buscar y crear espacios.
- La navegación a Home no debe borrar por defecto el `activeWorkspaceId`.
  Home puede actuar como capa de transición y permitir volver al workspace previo sin recomponer estado.
- `WorkspaceView` ya soporta dos superficies reales por `Page.kind`:
  `whiteboard` renderiza canvas + widgets;
  `document` renderiza una surface lineal de escritura sin viewport espacial.
  No tratar una `document page` como si fuera un widget grande ni reusar la lógica del canvas para su edición.
- Las `document pages` ahora también soportan jerarquía infinita por `parent_page_id`,
  pero esa jerarquía no debe aparecer en el sidebar izquierdo.
  En producto, el sidebar solo lista páginas raíz del workspace;
  los subdocumentos viven y se navegan desde el inspector derecho de la superficie `document`.
- El historial de "recientes" usado por Home vive de momento en `useWorkspaceUIStore` como señal local de apertura, no como fuente persistente del dominio backend.
- La creación de workspace desde Home y desde sidebar debe compartir el mismo flujo de entrada.
  Cambiar una de esas entradas sin alinear la otra introduce incoherencia de producto.
- `Create With AI` no debe reutilizar la `AIInputBar` del workspace ni el store de spotlight.
  Es una superficie propia del shell, con su propia barra de entrada, su propio store ligero de UI y backend como fuente de verdad de la sesión.

## Stores importantes

- Workspace domain store:
  [`frontend/src/store/useWorkspaceStore.ts`](../../frontend/src/store/useWorkspaceStore.ts)
- Store de drafts/persistencia documental por `page_id`:
  [`frontend/src/store/usePageDocumentStore.ts`](../../frontend/src/store/usePageDocumentStore.ts)
- Sesión UI local de `Create With AI`:
  [`frontend/src/store/useWorkspaceCreationStore.ts`](../../frontend/src/store/useWorkspaceCreationStore.ts)
- Persistencia de config con debounce:
  [`frontend/src/store/workspaceWidgetPersistence.ts`](../../frontend/src/store/workspaceWidgetPersistence.ts)
- Operaciones aplicadas desde IA:
  [`frontend/src/store/workspaceAIOperations.ts`](../../frontend/src/store/workspaceAIOperations.ts)
- Estado UI de foco:
  [`frontend/src/store/useWorkspaceUIStore.ts`](../../frontend/src/store/useWorkspaceUIStore.ts)
- Operaciones de kanban:
  [`frontend/src/store/useKanbanStore.ts`](../../frontend/src/store/useKanbanStore.ts)
- Cache de tareas:
  [`frontend/src/store/useTaskStore.ts`](../../frontend/src/store/useTaskStore.ts)
- Cache temporal/calendario:
  [`frontend/src/store/useCalendarStore.ts`](../../frontend/src/store/useCalendarStore.ts)
- Cache de initiatives:
  [`frontend/src/store/useInitiativeStore.ts`](../../frontend/src/store/useInitiativeStore.ts)
- Cache/store de tipos de tarea:
  [`frontend/src/store/useTaskTypeStore.ts`](../../frontend/src/store/useTaskTypeStore.ts)
- Cache/store de workflows:
  [`frontend/src/store/useWorkflowStore.ts`](../../frontend/src/store/useWorkflowStore.ts)
- Settings de conexión IA respaldados por backend:
  [`frontend/src/store/useAISettingsStore.ts`](../../frontend/src/store/useAISettingsStore.ts)

## Reglas prácticas

- El workspace activo sale de `useWorkspaceStore`.
- La vista activa del shell puede no coincidir con "estoy viendo el canvas".
  Si la app está en Home, `activeWorkspaceId` puede seguir existiendo como contexto de retorno.
- En `create_with_ai`, la fuente de verdad de la conversación y del blueprint vive en backend.
  El store frontend sólo guarda loading/error/transitorios de la vista.
- La configuración de conexión IA (`local | cloud`, modelos cloud, `hasApiKey`, estado de conexión) no vive en
  `useSettingsStore` ni en `localStorage`.
  La fuente de verdad es backend y el frontend la consume mediante `useAISettingsStore`.
- La timezone del perfil de usuario sí vive en `useSettingsStore` como preferencia local de la app.
  Si una superficie IA necesita interpretar referencias temporales del usuario, debe enviarla explícitamente al backend
  en la request en vez de asumir UTC o deducirla por heurística.
- El lienzo principal de `Create With AI` ya no debe renderizar el transcript como chat visible por defecto.
  Backend expone una `presentation` estructurada (`question` o `proposal`) y un `context_chips` editable.
  Si la propuesta está congelada, también expone `proposal_preview` con los módulos y seeds reales que se van a construir.
  El transcript completo sigue existiendo en `session.messages`, pero debe quedar en un drawer o superficie secundaria.
- Si la propuesta ya está lista para build, `Create With AI` puede ofrecer un CTA explícito de `Create Workspace`.
  Ese botón confirma el build desde la UI y debe usar el endpoint dedicado de construcción,
  no depender de que el usuario escriba una frase concreta en el chat.
- Las ediciones del banco de contexto de `Create With AI` no deben sintetizarse como texto libre en frontend.
  Deben viajar por el endpoint estructurado de contexto de la sesión y volver ya recalculadas desde backend.
- Crear workspaces se hace vía `createWorkspace`.
  Excepción: el flujo `Create With AI` crea el workspace desde un builder backend dedicado y, al completar, el shell debe abrir ese workspace ya construido.
- Cambios de `config` de widgets deben pasar por la lógica de persistencia existente, no por fetches manuales arbitrarios.
- Al cambiar de workspace se hace flush de guardados pendientes.
- Al tocar kanban o tareas, revisa también sus caches dedicadas.
- El shell puede mostrar un banner global cuando `execution_mode=cloud` pero la conexión no está `ready`.
  Ese banner debe abrir settings y no degradar silenciosamente a `local`.
- Las superficies de IA (`AIInputBar`, `Create With AI`) deben bloquearse con mensaje claro cuando backend indique
  `cloud_mode_not_ready`; no intentar fallback automático a local.
- El tracker ya no debe modelar la sesión real sólo en `useWorkspaceUIStore`.
  La fuente de verdad es el backend mediante `TaskTimeEntry` abierto.
  `useWorkspaceUIStore` solo conserva el foco de tarea seleccionado.
- La Title Bar puede mostrar una píldora global cuando existe un `TaskTimeEntry` abierto.
  Esa píldora es sólo indicador/navegación: si hay tracker en el workspace lo enfoca o restaura si está minimizado; si no hay tracker, abre `TaskDetailsModal` de la tarea activa.
- El `tracker` debe centrarse en tiempo vivo (`start / pause / resume`) sobre una tarea enfocada.
  El alta o corrección manual de tiempo histórico pertenece al calendario/editor temporal, no al tracker.
  `config.focusNote` puede existir como helper copy persistido y debe mostrarse sin interferir con la sesión viva.
- `TaskType` ya es entidad real de frontend. El modal global de tarea edita `task_type_id` y los kanban pueden usar `config.taskTypeIds` como filtro de vista.
- `TaskDetailsModal` ahora también edita `initiative_id`, presenta `Deadline` como etiqueta visible para `due_date` y puede leer timeline reciente desde el snapshot temporal.
- El contador de tiempo dentro de `TaskDetailsModal` puede iniciar o pausar la sesión viva de `TaskTimeEntry` para esa tarea.
  Debe reutilizar `useCalendarStore` y la entrada activa por workspace; si otra tarea estaba en marcha, backend cierra esa entrada al arrancar la nueva.
  No añadir desde aquí registro manual histórico: ese flujo sigue perteneciendo al calendario.
- `Initiative` sigue siendo el nombre técnico interno, pero en producto debe tratarse como `Epic`.
  La gestión principal ya no debe crecer como widget propio:
  vive en un `EpicModal` global, paralelo a `TaskDetailsModal`, abierto desde tareas y desde puntos contextuales de otras vistas.
- Si una tarea crea una épica desde `TaskDetailsModal`, la selección resultante debe volver al modal de tarea mediante estado UI global transitorio,
  no duplicando un segundo store de épicas ni acoplando callbacks entre widgets.
- El calendario nuevo consume snapshot agregado por rango visible.
  No debe reconstruir por su cuenta eventos, deadlines, bloques planeados y tiempo real desde stores dispersos.
- Matiz importante del patrón reactivo:
  el snapshot temporal sigue siendo la base para `events`, `schedule_blocks` y `time_entries`,
  pero los metadatos vivos de tarea que se muestran encima de ese snapshot (`title`, `initiative`, deadlines visibles) deben reconciliarse con `useTaskStore` para reflejar ediciones al instante.
- El calendario ya soporta también el registro manual de `TaskTimeEntry` desde su editor.
  Si el usuario quiere imputar tiempo histórico o ajustar una franja manualmente, dirigir ese flujo al calendario en vez de reintroducir inputs de duración sin contexto temporal.
- En la práctica actual, el kanban se está moviendo hacia "vista de tareas" y no "dueño del dominio":
  puede apuntar a un workflow local o reutilizable y además filtrar qué subconjunto de tareas muestra por tipo.
- Fase 1 del patrón reactivo canónico ya está en marcha:
  `useTaskStore` y `useWorkflowStore` son la base reactiva para tareas/workflows,
  mientras `useKanbanStore` debe tratarse sobre todo como capa de operaciones del board y compatibilidad, no como fuente paralela de verdad para renderizar tareas.
- Fase 2 ya elimina el cache por board en `useKanbanStore` para render normal.
  Si un kanban necesita tareas, debe derivarlas desde `useTaskStore` + definición visible del workflow.
- El editor estructurado de workflows ya no debería vivir como solución principal dentro de settings del kanban.
  La dirección correcta es `workflow_builder` como widget propio que edita todos los workflows reales del workspace y sus task types.
- `TaskList` ya puede actuar también como punto de creación global:
  si el usuario elige un `TaskType` con `default_workflow_id`, el workflow inicial de la nueva tarea se resuelve desde ahí sin depender de un board kanban.
- Al cambiar el `TaskType` de una tarea existente, no resolver la migración de workflow en UI con reglas ad hoc.
  El backend decide si la tarea debe saltar al `default_workflow_id` del nuevo tipo y, si ocurre, la devuelve ya recolocada en el estado inicial del workflow de destino.
- Si el usuario cambia explícitamente el `workflow_id` de una tarea desde la UI, tratarlo también como migración.
  Backend recoloca la tarea en el estado inicial del workflow destino y la UI debe reflejar ese resultado sin intentar preservar estados de workflows distintos.
- La UI no debe reinterpretar por su cuenta cuándo una tarea está completada.
  Backend devuelve `completed` ya reconciliado con el modo del workflow, y los toggles deben respetar que en `workflow_terminal` el check es derivado y read-only.
- En kanban, el selector de completion no debe comportarse como setting editable del board cuando hay workflow enlazado.
  Ese modo se deriva del workflow y la UI del board debe tratarlo como información read-only.
- En kanban, `config.columns` y `config.columnOrder` siguen existiendo por compatibilidad/persistencia,
  pero el render debe derivar columnas y completion mode desde el workflow canónico del store cuando esté disponible.
- Si una vista de tareas necesita nombre/color/estado/completion de una tarea, no confiar ciegamente en `task.workflow` embebido.
  Preferir resolver la definición actual del workflow desde los stores canónicos y usar el snapshot embebido solo como fallback.
- El motor compartido de filtros de tareas ya cubre también `taskTypeIds`, así que si añades filtros en otras vistas conviene reutilizar `taskFilterUtils` en vez de reimplementar esa lógica.
- `useWorkspaceUIStore` puede alojar foco temporal compartido del workspace, como búsqueda de tareas o chips efímeros de filtro, siempre que no formen parte de una vista persistida.
  Hoy esa capa ligera ya soporta búsqueda global de tareas y un foco efímero por workflow/estado/tag usado por `TaskList`.
- Ese mismo foco efímero compartido puede cubrir también `initiative` cuando `TaskList` o otra vista quieren centrar la navegación del workspace en una épica concreta.
- `useWorkspaceUIStore` también puede guardar drafts transitorios de creación para modales globales cuando una vista necesita abrir un editor sin persistir todavía el recurso; `TaskList` usa ese patrón para crear tareas.
- Preferencia explícita de UX del usuario para el canvas: el arrastre de widgets debe sentirse 1:1 con el ratón, sin smoothing, sin retardo visual y sin introducir animaciones/inercia que hagan que el widget "persiga" al cursor.
  En Framer Motion, preservar especialmente `dragElastic={0}` y `dragMomentum={false}` en los widgets salvo petición explícita del usuario.
  Si el canvas usa zoom por `scale`, el drag del widget debe compensar esa escala. Si no, cursor y header se separan aunque `dragElastic` sea `0`.
- Excepción permitida: las acciones programáticas de viewport (`viewportTargetWidgetId`, overview del workspace y botones de zoom +/- de la Title Bar) pueden animar posición/zoom de forma breve y ágil.
  No extender esa animación a drag manual del canvas, drag de widgets, resize ni operaciones directas del puntero.
- Para overlays reutilizables que salen por portal o `position: fixed`, no leer el zoom global directamente. Usar el contexto de workspace overlay scale para que dentro del canvas hereden zoom y fuera de él se queden en `1`.
- Para overlays contextuales nacidos dentro del workspace, usar también la capa contextual de overlays del workspace. No deben pasar por encima de la sidebar o la titlebar; los únicos que deben superar el shell son modales globales reales.
- Excepción importante: una confirmación modal puede nacer desde un widget pero seguir comportándose como modal de pantalla, con tamaño estable independiente del zoom. No heredar `overlayScale` por defecto cuando la UX esperada es de modal global.
- El orden visual de widgets en el canvas debe seguir la interacción del usuario, no sólo el orden de creación. Al enfocar/clicar un widget, su `layout.zIndex` debe subir y persistirse en backend.
- Ese stack de `layout.zIndex` debe mantenerse compacto dentro de cada workspace. Si un widget pasa al frente, reindexar el orden relativo a una secuencia corta (`1..n`) en vez de dejar crecer el contador sin límite.
- El zoom del workspace es una preferencia persistente de UI. Debe sobrevivir a recargas y a cambios de foco/ventana de la app, no resetearse a `1` al desmontar el canvas.
- El viewport del workspace también debe sobrevivir a cambios `Home <-> workspace` y restaurarse por workspace cuando el canvas se desmonta y vuelve a montarse.
- El minimizado de widgets debe tratarse como parte del `layout` persistido del widget, no como foco efímero.
  Si un widget está minimizado, su estado vive en backend/SQLite dentro de `layout.minimized` y `layout.minimizedAt`.
  La rail de restauración debe vivir fuera del canvas escalado para no heredar el zoom del workspace.

## Persistencia optimista

El patrón actual es:

1. actualizar el store local primero
2. persistir al backend después
3. restaurar estado previo si falla

Para `config` de widget hay debounce de 300 ms en `workspaceWidgetPersistence.ts`. Antes de cerrar la app, Electron intercepta `before-quit` y dispara `flush-pending-saves` por IPC para vaciar los pendientes.

Las `document pages` siguen el mismo patrón general, pero con su propia capa:

1. hidratar draft local desde `workspace.pages[].document_state`
2. actualizar el draft local primero
3. persistir `PageDocumentState` después con debounce propio
4. conservar el draft si falla el guardado y exponer error/retry implícito en siguiente edición

No meter persistencia documental dentro de `workspaceWidgetPersistence.ts`, porque no pertenece al dominio de widgets.

La navegación jerárquica de páginas documento tampoco pertenece al dominio de widgets:

1. backend persiste `Page.parent_page_id` como fuente de verdad
2. frontend deriva el árbol documental desde `workspace.pages`
3. el inspector derecho crea y recorre subdocumentos
4. el sidebar sigue tratando solo páginas raíz como navegación principal del workspace

El foco temporal del workspace no se persiste en `Widget.config`; es estado de sesión y debe vivir en stores UI.
- Si el usuario cambia de página o whiteboard dentro del workspace, el foco de IA debe volver a `global`.
  No arrastrar `focusedWidgetId` entre superficies distintas.

## Flujo de widgets

- Catálogo visual y tamaños por defecto:
  [`frontend/src/lib/widgetCatalog.ts`](../../frontend/src/lib/widgetCatalog.ts)
- Tipos y contratos TS:
  [`frontend/src/types/widget.ts`](../../frontend/src/types/widget.ts)
- Tipos temporales:
  [`frontend/src/types/temporal.ts`](../../frontend/src/types/temporal.ts)
- Render del canvas:
  [`frontend/src/features/workspace/WorkspaceRenderer.tsx`](../../frontend/src/features/workspace/WorkspaceRenderer.tsx)
- Tarjeta/contenedor visual:
  [`frontend/src/features/workspace/WorkspaceWidgetCard.tsx`](../../frontend/src/features/workspace/WorkspaceWidgetCard.tsx)

## Cómo añadir o cambiar un widget

1. Ajustar tipos en `frontend/src/types/widget.ts` si cambia el contrato.
2. Actualizar catálogo en `frontend/src/lib/widgetCatalog.ts` si es un widget visible/creable.
3. Conectar render en workspace si aplica.
4. Alinear defaults de nombre, layout o config con los helpers/store existentes.
5. Revisar el impacto en IA si el widget puede ser manipulado por spotlight.

Nota de `calendar`:

- `calendar` persiste `view`, `focusDate`, `visibleLayers`, `filters` y `showWeekends`.
- `calendar.timelineZoom` también se persiste y permite ajustar las vistas horarias de `0.5` a `3`.
- Al cambiar `view`, aplicar también el preset de layout correspondiente (`day`, `three_day`, `week`, `month`).

## No asumir

- No asumir Tailwind como sistema principal de estilos si el código no lo usa ahí.
- No asumir que un cambio de store se persiste solo.
- No asumir que todos los widgets comparten el mismo contrato de `config`.
