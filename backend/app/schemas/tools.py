from typing import Annotated, Any, Dict, List, Literal, Optional, Tuple, Type, Union

from pydantic import BaseModel, Discriminator, Field, TypeAdapter

WidgetTypeLiteral = Literal[
    "notes",
    "kanban",
    "checklist",
    "clock",
    "task_list",
    "tracker",
    "calendar",
    "workflow_builder",
    "epic_overview",
]

ToolContextLiteral = Literal[
    "global",
    "focused_notes",
    "focused_checklist",
    "focused_clock",
    "focused_kanban",
    "focused_task_list",
    "focused_tracker",
    "focused_calendar",
    "focused_workflow_builder",
    "focused_epic_overview",
]


class BaseToolCall(BaseModel):
    tool_name: str


class CreateWidgetTool(BaseToolCall):
    tool_name: Literal["CreateWidgetTool"]
    widget_type: WidgetTypeLiteral = Field(
        description="Tipo de widget a crear."
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="Nombre opcional del widget. Si no se indica, backend usará el nombre por defecto del tipo.",
    )
    initial_content: Optional[str] = Field(
        default="",
        description="Solo para `notes`. Contenido inicial en Markdown que backend convertirá a HTML.",
    )
    initial_columns: Optional[List[str]] = Field(
        default=None,
        description="Solo para `kanban`. Lista ordenada de títulos de columna. Si se omite, el tablero se crea con columnas por defecto ('To Do', 'In Progress').",
    )


class ArchiveWidgetTool(BaseToolCall):
    tool_name: Literal["ArchiveWidgetTool"]
    widget_type: WidgetTypeLiteral = Field(
        description="Tipo del widget objetivo o tipo a archivar en bloque."
    )
    widget_id: Optional[str] = Field(
        default=None,
        description="Rellenar solo si la intención recae explícitamente sobre el widget focuseado.",
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="Nombre exacto del widget objetivo si el usuario lo menciona.",
    )
    apply_to_all: bool = Field(
        default=False,
        description="Solo true si el usuario pide archivar todos los widgets de ese tipo.",
    )


class RestoreWidgetTool(BaseToolCall):
    tool_name: Literal["RestoreWidgetTool"]
    widget_type: WidgetTypeLiteral = Field(
        description="Tipo del widget objetivo o tipo a restaurar en bloque."
    )
    widget_id: Optional[str] = Field(
        default=None,
        description="Rellenar solo si la intención recae explícitamente sobre el widget focuseado archivado.",
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="Nombre exacto del widget archivado si el usuario lo menciona.",
    )
    apply_to_all: bool = Field(
        default=False,
        description="Solo true si el usuario pide restaurar todos los widgets de ese tipo.",
    )


class RenameWidgetTool(BaseToolCall):
    tool_name: Literal["RenameWidgetTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="Rellenar solo si la intención recae explícitamente sobre el widget focuseado.",
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="Nombre exacto del widget objetivo si el usuario lo menciona."
    )
    new_name: str


class UpdateNoteContentTool(BaseToolCall):
    tool_name: Literal["UpdateNoteContentTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="Si hay widget focuseado y la intención es ambigua, usar su UUID.",
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="Usar solo si no hay widget_id o si el usuario nombra otra nota.",
    )
    action: Literal["append", "replace", "clear"]
    content: str = Field(
        default="",
        description="Contenido en Markdown. Debe ir vacío si la acción es `clear`.",
    )


class ManageChecklistItemTool(BaseToolCall):
    tool_name: Literal["ManageChecklistItemTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del checklist objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "edit", "delete", "toggle", "reorder", "clear_completed"]
    item_id: Optional[str] = Field(
        default=None,
        description="Obligatorio para edit, delete, toggle y reorder. No se usa en create ni clear_completed.",
    )
    label: Optional[str] = Field(
        default=None,
        description="Texto del item. Obligatorio para create y edit.",
    )
    completed: Optional[bool] = Field(
        default=None,
        description="Estado explícito para toggle. Si se omite, backend invierte el valor actual.",
    )
    target_index: Optional[int] = Field(
        default=None,
        description="Índice destino para reorder.",
    )


class ConfigureChecklistTool(BaseToolCall):
    tool_name: Literal["ConfigureChecklistTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del checklist objetivo, normalmente inyectado desde foco.",
    )
    show_today_tasks: bool


class ConfigureClockTool(BaseToolCall):
    tool_name: Literal["ConfigureClockTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del clock objetivo, normalmente inyectado desde foco.",
    )
    mode: Optional[Literal["current_time", "countdown", "stopwatch", "pomodoro"]] = None
    countdown_duration_minutes: Optional[int] = Field(default=None, ge=1, le=1440)
    pomodoro_focus_minutes: Optional[int] = Field(default=None, ge=1, le=180)
    pomodoro_break_minutes: Optional[int] = Field(default=None, ge=1, le=180)


class ConfigureTrackerTool(BaseToolCall):
    tool_name: Literal["ConfigureTrackerTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del tracker objetivo, normalmente inyectado desde foco.",
    )
    task_id: Optional[str] = Field(
        default=None,
        description="ID exacto de la tarea que debe quedar asignada al tracker. null + clear_task_id=true para limpiar selección.",
    )
    clear_task_id: bool = Field(
        default=False,
        description="Solo true si el usuario pide desasignar la tarea del tracker.",
    )


class ControlClockTool(BaseToolCall):
    tool_name: Literal["ControlClockTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del clock objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["start", "pause", "reset"]


class ManageKanbanColumnTool(BaseToolCall):
    tool_name: Literal["ManageKanbanColumnTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del kanban objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete", "reorder"]
    column_id: Optional[str] = Field(
        default=None,
        description="Requerido para update, delete y reorder.",
    )
    title: Optional[str] = Field(
        default=None,
        description="Título opcional para create o update.",
    )
    position: Optional[int] = Field(
        default=None,
        ge=0,
        description="Índice destino para create o reorder. Si se omite en create, la columna se añade al final.",
    )
    kind: Optional[Literal["pending", "active", "done", "cancelled"]] = Field(
        default=None,
        description="Kind opcional para update. La estructura del flujo se edita desde Workflow Builder, no desde boards enlazados.",
    )
    color: Optional[str] = Field(
        default=None,
        description="Color opcional para update.",
    )


class ConfigureKanbanTool(BaseToolCall):
    tool_name: Literal["ConfigureKanbanTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del kanban objetivo, normalmente inyectado desde foco.",
    )
    completion_mode: Optional[Literal["manual", "workflow_terminal"]] = Field(
        default=None,
        description="Modo de completado del board. Si el board está enlazado a un workflow, manda el workflow y este campo no es editable desde kanban.",
    )
    task_type_ids: Optional[List[str]] = Field(
        default=None,
        description="Lista de task type IDs permitidos en el board. null = no tocar, [] = limpiar filtro.",
    )


class ManageInitiativeTool(BaseToolCall):
    tool_name: Literal["ManageInitiativeTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del widget de épicas objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    initiative_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    title: Optional[str] = Field(
        default=None,
        description="Título de la épica para create o update.",
    )
    description: Optional[str] = Field(
        default=None,
        description="Descripción rich text en Markdown para create o update.",
    )
    target_date: Optional[str] = Field(
        default=None,
        description="Fecha objetivo ISO `YYYY-MM-DD` opcional para create o update.",
    )
    target_date_clear: bool = Field(
        default=False,
        description="Solo true si el usuario pide quitar la fecha objetivo.",
    )
    status: Optional[Literal["active", "on_hold", "completed", "cancelled"]] = Field(
        default=None,
        description="Estado opcional de la épica para create o update.",
    )
    task_ids_to_link: Optional[List[str]] = Field(
        default=None,
        description="IDs exactos de tareas a asignar a la épica. null = no tocar, [] = ninguna.",
    )
    task_ids_to_unlink: Optional[List[str]] = Field(
        default=None,
        description="IDs exactos de tareas a desasignar de la épica en update. null = no tocar, [] = ninguna.",
    )


class ConfigureWorkflowBuilderTool(BaseToolCall):
    tool_name: Literal["ConfigureWorkflowBuilderTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del workflow builder objetivo, normalmente inyectado desde foco.",
    )
    selected_workflow_id: Optional[str] = Field(
        default=None,
        description="Workflow seleccionado en el builder. null + clear_selected_workflow=true para limpiar selección.",
    )
    clear_selected_workflow: bool = Field(
        default=False,
        description="Solo true si el usuario pide limpiar la selección del workflow actual.",
    )


class ManageWorkflowTool(BaseToolCall):
    tool_name: Literal["ManageWorkflowTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del workflow builder objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    workflow_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete. En create se omite.",
    )
    name: Optional[str] = Field(
        default=None,
        description="Nombre del workflow para create o update.",
    )


class ManageWorkflowStateTool(BaseToolCall):
    tool_name: Literal["ManageWorkflowStateTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del workflow builder objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    workflow_id: Optional[str] = Field(
        default=None,
        description="Workflow objetivo. Si se omite, backend intenta usar el workflow seleccionado en el builder.",
    )
    state_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    name: Optional[str] = Field(
        default=None,
        description="Nombre del estado para create o update.",
    )
    color: Optional[str] = Field(
        default=None,
        description="Color opcional del estado para create o update.",
    )
    position: Optional[int] = Field(
        default=None,
        ge=0,
        description="Posición destino para create o reorder/update.",
    )
    category: Optional[Literal["pending", "active", "done", "cancelled"]] = Field(
        default=None,
        description="Categoría del estado para create o update.",
    )


class ManageWorkflowTransitionTool(BaseToolCall):
    tool_name: Literal["ManageWorkflowTransitionTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del workflow builder objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    workflow_id: Optional[str] = Field(
        default=None,
        description="Workflow objetivo. Si se omite, backend intenta usar el workflow seleccionado en el builder.",
    )
    transition_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    from_state_id: Optional[str] = Field(
        default=None,
        description="Estado origen para create o update.",
    )
    to_state_id: Optional[str] = Field(
        default=None,
        description="Estado destino para create o update.",
    )


class ManageTaskTypeTool(BaseToolCall):
    tool_name: Literal["ManageTaskTypeTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del workflow builder objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    task_type_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    name: Optional[str] = Field(
        default=None,
        description="Nombre del tipo de tarea para create o update.",
    )
    icon: Optional[str] = Field(
        default=None,
        description="Icon id opcional para create o update.",
    )
    color: Optional[str] = Field(
        default=None,
        description="Color opcional para create o update.",
    )
    default_workflow_id: Optional[str] = Field(
        default=None,
        description="Workflow por defecto opcional para create o update.",
    )
    default_workflow_id_clear: bool = Field(
        default=False,
        description="Solo true si el usuario pide quitar el workflow por defecto del task type.",
    )


class ManageTaskTool(BaseToolCall):
    tool_name: Literal["ManageTaskTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="Widget de contexto (`kanban` o `task_list`) normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    task_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    title: Optional[str] = Field(
        default=None,
        description="Título para create o update.",
    )
    description: Optional[str] = Field(
        default=None,
        description="Descripción rich text en Markdown para create o update.",
    )
    due_date: Optional[str] = Field(
        default=None,
        description="Fecha ISO `YYYY-MM-DD` opcional para create o update.",
    )
    due_date_clear: bool = Field(
        default=False,
        description="Solo true si el usuario pide quitar la fecha.",
    )
    completed: Optional[bool] = Field(
        default=None,
        description="Estado manual de finalización para update. Usar true si el usuario pide finalizar/completar una tarea y false si pide reabrirla.",
    )
    tags: Optional[List[str]] = Field(
        default=None,
        description="Lista opcional de etiquetas por nombre.",
    )
    initiative_id: Optional[str] = Field(
        default=None,
        description="ID de la épica (initiative) a asignar en create o update. Usar el ID exacto del contexto WORKSPACE DOMAIN.",
    )
    initiative_id_clear: bool = Field(
        default=False,
        description="Solo true si el usuario pide quitar la épica de la tarea.",
    )
    task_type_id: Optional[str] = Field(
        default=None,
        description="ID del tipo de tarea a asignar en create o update. Usar el ID exacto del contexto WORKSPACE DOMAIN.",
    )
    task_type_id_clear: bool = Field(
        default=False,
        description="Solo true si el usuario pide quitar el tipo de tarea.",
    )
    workflow_id: Optional[str] = Field(
        default=None,
        description="ID del workflow donde crear la tarea (solo create). Si se omite, se usa el workflow por defecto o el del filtro activo.",
    )
    column_id: Optional[str] = Field(
        default=None,
        description="ID de la columna/estado destino al crear desde kanban. Si se omite, se usa la primera columna visible.",
    )
    estimate_minutes: Optional[int] = Field(
        default=None,
        ge=1,
        description="Estimación de tiempo en minutos para create o update.",
    )


class TransitionTaskTool(BaseToolCall):
    tool_name: Literal["TransitionTaskTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="Widget de contexto (`kanban` o `task_list`) normalmente inyectado desde foco.",
    )
    task_id: str
    target_state_id: str = Field(
        description="ID del estado o columna destino."
    )


class ConfigureTaskListTool(BaseToolCall):
    tool_name: Literal["ConfigureTaskListTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del task list objetivo, normalmente inyectado desde foco.",
    )
    sort: Optional[Literal["created_desc", "due_date_asc"]] = None
    workflow_ids: Optional[List[str]] = None
    task_type_ids: Optional[List[str]] = None
    initiative_ids: Optional[List[str]] = None
    state_types: Optional[List[Literal["pending", "active", "done", "cancelled"]]] = None
    state_id: Optional[str] = None
    clear_state_id: bool = False
    tag_ids: Optional[List[str]] = None
    completion: Optional[Literal["all", "open", "completed"]] = None
    date: Optional[Literal["all", "overdue", "today", "this_week", "unscheduled"]] = None


class ManageTaskTimeTool(BaseToolCall):
    tool_name: Literal["ManageTaskTimeTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="Widget de contexto (`tracker` o `calendar`) normalmente inyectado desde foco.",
    )
    action: Literal["start", "play", "stop", "pause", "switch", "log_manual"]
    task_id: Optional[str] = Field(
        default=None,
        description="Requerido para switch y log_manual. En start/play puede omitirse si el tracker ya tiene una tarea asignada.",
    )
    entry_id: Optional[str] = Field(
        default=None,
        description="Opcional para stop si el usuario apunta a una entrada concreta.",
    )
    started_at: Optional[str] = Field(
        default=None,
        description="Datetime ISO opcional. Si se omite, backend usa ahora.",
    )
    ended_at: Optional[str] = Field(
        default=None,
        description="Datetime ISO opcional para stop o log_manual. Si se omite en stop, backend usa ahora.",
    )
    notes: Optional[str] = Field(
        default=None,
        description="Notas opcionales de la entrada de tiempo.",
    )


class ManageTaskScheduleBlockTool(BaseToolCall):
    tool_name: Literal["ManageTaskScheduleBlockTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del calendar objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    block_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    task_id: Optional[str] = Field(
        default=None,
        description="Requerido para create y opcional en update si se quiere reasignar el bloque a otra tarea.",
    )
    starts_at: Optional[str] = Field(
        default=None,
        description="Datetime ISO opcional. Si se omite en create, backend usa ahora.",
    )
    ends_at: Optional[str] = Field(
        default=None,
        description="Datetime ISO opcional. Si se omite en create, backend aplica una duración segura por defecto.",
    )
    all_day: Optional[bool] = Field(
        default=None,
        description="Marca opcional all-day. Si es true y no se indica fin, backend extiende el bloque hasta el día siguiente.",
    )
    status: Optional[Literal["planned", "cancelled", "completed"]] = Field(
        default=None,
        description="Estado opcional del bloque planificado.",
    )
    source: Optional[Literal["manual", "ai", "drag_drop"]] = Field(
        default=None,
        description="Origen opcional del bloque. Si se omite desde IA, backend usa `ai`.",
    )


class ManageCalendarEventTool(BaseToolCall):
    tool_name: Literal["ManageCalendarEventTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del calendar objetivo, normalmente inyectado desde foco.",
    )
    action: Literal["create", "update", "delete"]
    event_id: Optional[str] = Field(
        default=None,
        description="Requerido para update y delete.",
    )
    title: Optional[str] = None
    description: Optional[str] = None
    starts_at: Optional[str] = None
    ends_at: Optional[str] = None
    all_day: Optional[bool] = None
    timezone: Optional[str] = None
    color: Optional[str] = None
    location: Optional[str] = None
    status: Optional[Literal["confirmed", "cancelled"]] = None


class ConfigureCalendarTool(BaseToolCall):
    tool_name: Literal["ConfigureCalendarTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="UUID del calendar objetivo, normalmente inyectado desde foco.",
    )
    view: Optional[Literal["day", "three_day", "week", "month"]] = None
    focus_date: Optional[str] = Field(
        default=None,
        description="Fecha ISO `YYYY-MM-DD` o null explícito mediante clear_focus_date.",
    )
    clear_focus_date: bool = False
    visible_layers: Optional[List[Literal["events", "deadlines", "planned", "tracked", "epics"]]] = None
    workflow_ids: Optional[List[str]] = None
    task_type_ids: Optional[List[str]] = None
    initiative_ids: Optional[List[str]] = None
    include_completed_tasks: Optional[bool] = None
    show_weekends: Optional[bool] = None


class RespondTool(BaseToolCall):
    """Herramienta para responder preguntas del usuario sin realizar ninguna mutación.
    Usar cuando el usuario hace una pregunta informativa que no requiere crear, modificar ni borrar nada.
    """
    tool_name: Literal["RespondTool"]
    message: str = Field(description="Respuesta en lenguaje natural a la pregunta del usuario, basada en el contexto del workspace.")


GLOBAL_TOOL_MODELS: Tuple[Type[BaseToolCall], ...] = (
    CreateWidgetTool,
    ArchiveWidgetTool,
    RestoreWidgetTool,
    RenameWidgetTool,
    RespondTool,
)

TOOL_MODELS_BY_CONTEXT: Dict[str, Tuple[Type[BaseToolCall], ...]] = {
    "global": GLOBAL_TOOL_MODELS,
    "focused_notes": GLOBAL_TOOL_MODELS + (
        UpdateNoteContentTool,
    ),
    "focused_checklist": GLOBAL_TOOL_MODELS + (
        ManageChecklistItemTool,
        ConfigureChecklistTool,
    ),
    "focused_clock": GLOBAL_TOOL_MODELS + (
        ConfigureClockTool,
        ControlClockTool,
    ),
    "focused_kanban": GLOBAL_TOOL_MODELS + (
        ManageKanbanColumnTool,
        ConfigureKanbanTool,
        ManageTaskTool,
        TransitionTaskTool,
    ),
    "focused_task_list": GLOBAL_TOOL_MODELS + (
        ManageTaskTool,
        TransitionTaskTool,
        ConfigureTaskListTool,
    ),
    "focused_tracker": GLOBAL_TOOL_MODELS + (
        ConfigureTrackerTool,
        ManageTaskTimeTool,
    ),
    "focused_calendar": GLOBAL_TOOL_MODELS + (
        ManageCalendarEventTool,
        ConfigureCalendarTool,
        ManageTaskTimeTool,
        ManageTaskScheduleBlockTool,
    ),
    "focused_workflow_builder": GLOBAL_TOOL_MODELS + (
        ConfigureWorkflowBuilderTool,
        ManageWorkflowTool,
        ManageWorkflowStateTool,
        ManageWorkflowTransitionTool,
        ManageTaskTypeTool,
    ),
    "focused_epic_overview": GLOBAL_TOOL_MODELS + (
        ManageInitiativeTool,
    ),
}

ALL_TOOL_MODELS: Tuple[Type[BaseToolCall], ...] = tuple(
    {
        model.__name__: model
        for models in TOOL_MODELS_BY_CONTEXT.values()
        for model in models
    }.values()
)

ToolCallSchema = Annotated[
    Union[
        CreateWidgetTool,
        ArchiveWidgetTool,
        RestoreWidgetTool,
        RenameWidgetTool,
        RespondTool,
        UpdateNoteContentTool,
        ManageChecklistItemTool,
        ConfigureChecklistTool,
        ConfigureClockTool,
        ConfigureTrackerTool,
        ControlClockTool,
        ManageKanbanColumnTool,
        ConfigureKanbanTool,
        ManageInitiativeTool,
        ConfigureWorkflowBuilderTool,
        ManageWorkflowTool,
        ManageWorkflowStateTool,
        ManageWorkflowTransitionTool,
        ManageTaskTypeTool,
        ManageTaskTool,
        TransitionTaskTool,
        ConfigureTaskListTool,
        ConfigureTrackerTool,
        ManageTaskTimeTool,
        ManageTaskScheduleBlockTool,
        ManageCalendarEventTool,
        ConfigureCalendarTool,
    ],
    Discriminator("tool_name"),
]

DEFAULT_TOOL_CALL_ADAPTER = TypeAdapter(List[ToolCallSchema])


def get_tool_models_for_context(tool_context: str) -> Tuple[Type[BaseToolCall], ...]:
    return TOOL_MODELS_BY_CONTEXT.get(tool_context, GLOBAL_TOOL_MODELS)


def get_tool_names_for_context(tool_context: str) -> List[str]:
    return [model.__name__ for model in get_tool_models_for_context(tool_context)]


def _build_tool_call_adapter(
    tool_models: Optional[Tuple[Type[BaseToolCall], ...]] = None,
) -> TypeAdapter:
    if not tool_models:
        return DEFAULT_TOOL_CALL_ADAPTER

    union_schema = Annotated[Union[tool_models], Discriminator("tool_name")]
    return TypeAdapter(List[union_schema])


def build_tool_json_schema(
    tool_context: str,
) -> Dict[str, Any]:
    return _build_tool_call_adapter(get_tool_models_for_context(tool_context)).json_schema()


def validate_tool_calls(
    payload: str,
    tool_context: str,
) -> List[BaseToolCall]:
    adapter = _build_tool_call_adapter(get_tool_models_for_context(tool_context))
    return adapter.validate_json(payload)
