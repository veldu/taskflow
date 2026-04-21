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
    widget_name: str = Field(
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
    action: Literal["create", "edit", "delete", "toggle", "reorder"]
    item_id: Optional[str] = Field(
        default=None,
        description="Obligatorio para edit, delete, toggle y reorder.",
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
    action: Literal["create", "rename", "delete"]
    column_id: Optional[str] = Field(
        default=None,
        description="Requerido para rename y delete.",
    )
    title: Optional[str] = Field(
        default=None,
        description="Requerido para create y rename.",
    )
    position: Optional[int] = Field(
        default=None,
        ge=0,
        description="Índice destino para create. Si se omite, la columna se añade al final.",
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
    action: Literal["start", "stop", "switch", "log_manual"]
    task_id: Optional[str] = Field(
        default=None,
        description="Requerido para start, switch y log_manual.",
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
        ManageTaskTool,
        TransitionTaskTool,
    ),
    "focused_task_list": GLOBAL_TOOL_MODELS + (
        ManageTaskTool,
        TransitionTaskTool,
        ConfigureTaskListTool,
    ),
    "focused_tracker": GLOBAL_TOOL_MODELS + (
        ManageTaskTimeTool,
    ),
    "focused_calendar": GLOBAL_TOOL_MODELS + (
        ManageCalendarEventTool,
        ConfigureCalendarTool,
        ManageTaskTimeTool,
    ),
    "focused_workflow_builder": GLOBAL_TOOL_MODELS,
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
        ControlClockTool,
        ManageKanbanColumnTool,
        ManageTaskTool,
        TransitionTaskTool,
        ConfigureTaskListTool,
        ManageTaskTimeTool,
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
