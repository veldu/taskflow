from pydantic import BaseModel, Field, RootModel, Discriminator
from typing import Literal, Union, List, Annotated, Optional

class BaseToolCall(BaseModel):
    tool_name: str

class ManageWidgetTool(BaseToolCall):
    """Maneja el ciclo de vida del contenedor: Crear, Archivar (Borrar) o Restaurar."""
    tool_name: Literal["ManageWidgetTool"]
    action: Literal["create", "archive", "restore"] = Field(
        description="La acción a realizar. Usa 'archive' para borrar o eliminar."
    )
    widget_type: Literal["notes", "kanban", "checklist", "clock"] = Field(
        description="El tipo de widget a crear, archivar o restaurar."
    )
    widget_id: Optional[str] = Field(
        default=None,
        description="SOLO populado si la intención del usuario recae explícitamente sobre el widget enfocado (indicado en el system prompt). Si el usuario nombra OTRO widget, dejar vacío."
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="El nombre del widget objetivo. Si el prompt contiene exclusiones o negaciones, deduce el objetivo correcto basándote en el contexto proporcionado y copia su nombre EXACTO. Ignorar si apply_to_all es true."
    )
    apply_to_all: bool = Field(
        default=False,
        description="Pon a true SOLO si el usuario pide explícitamente archivar/restaurar TODOS los widgets."
    )
    initial_content: Optional[str] = Field(
        default="",
        description="USAR SOLO CUANDO LA ACCIÓN ES 'create' Y EL widget_type ES 'notes'. El texto inicial de la nota en Markdown."
    )

class RenameWidgetTool(BaseToolCall):
    tool_name: Literal["RenameWidgetTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="SOLO populado si la intención del usuario recae explícitamente sobre el widget enfocado (indicado en el system prompt). Si el usuario nombra OTRO widget, dejar vacío."
    )
    widget_name: str = Field(
        description="El nombre del widget objetivo a modificar. Si el prompt contiene exclusiones o negaciones, deduce el objetivo correcto basándote en el contexto proporcionado y copia su nombre EXACTO."
    )
    new_name: str

class UpdateNoteContentTool(BaseToolCall):
    """Herramienta hiper-específica y segura para editar el texto de una nota existente."""
    tool_name: Literal["UpdateNoteContentTool"]
    widget_id: Optional[str] = Field(
        default=None,
        description="CRITICAL: If there is a CURRENTLY FOCUSED WIDGET and the user's request is ambiguous (e.g., 'write a poem', 'summarize', 'delete it'), you MUST fill this field with its UUID."
    )
    widget_name: Optional[str] = Field(
        default=None,
        description="Fill this ONLY if you don't have a widget_id or if the user explicitly names a different note."
    )
    action: Literal["append", "replace", "clear"] = Field(
        description="'replace': Use for MOST operations—improving, rewriting, AND removing specific sections. When removing a section, output the FULL remaining text without that section. 'append': ONLY when user explicitly says 'add at the end'. 'clear': ONLY when user says 'delete everything' or 'erase all'. NEVER use 'clear' to remove a single section. When in doubt, use 'replace'."
    )
    content: str = Field(
        default="", 
        description="El texto en Markdown. Obligatoriamente vacío ('') si la action es 'clear'."
    )

class ManageKanbanColumnTool(BaseToolCall):
    tool_name: Literal["ManageKanbanColumnTool"]
    widget_id: str = Field(description="El UUID del widget kanban objetivo.")
    action: Literal["create", "rename", "delete"]
    column_id: Optional[str] = Field(
        default=None,
        description="Requerido para rename y delete."
    )
    title: Optional[str] = Field(
        default=None,
        description="Requerido para create y rename."
    )

class ManageKanbanTaskTool(BaseToolCall):
    tool_name: Literal["ManageKanbanTaskTool"]
    widget_id: str = Field(description="El UUID del widget kanban objetivo.")
    action: Literal["create", "edit", "move", "delete"]
    task_id: Optional[str] = Field(
        default=None,
        description="Requerido para edit, move y delete."
    )
    title: Optional[str] = Field(
        default=None,
        description="Requerido para create y opcional para edit."
    )
    description: Optional[str] = Field(
        default=None,
        description="Opcional para create y edit."
    )
    target_column_id: Optional[str] = Field(
        default=None,
        description="Requerido para create y move."
    )
    tags: Optional[List[str]] = Field(
        default=None,
        description="Lista opcional de etiquetas para create o edit."
    )

ToolCallSchema = Annotated[
    Union[
        ManageWidgetTool,
        RenameWidgetTool,
        UpdateNoteContentTool,
        ManageKanbanColumnTool,
        ManageKanbanTaskTool,
    ],
    Discriminator("tool_name")
]

class ToolCallList(RootModel):
    root: List[ToolCallSchema] = Field(
        description="Un array JSON válido que contiene una o más llamadas a herramientas."
    )
