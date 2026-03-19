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
    widget_type: Literal["notes"] = Field(
        description="El tipo de widget. (Solo 'notes' soportado actualmente)."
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
        description="USAR SOLO CUANDO LA ACCIÓN ES 'create'. El texto inicial de la nota en Markdown."
    )

class RenameWidgetTool(BaseToolCall):
    tool_name: Literal["RenameWidgetTool"]
    widget_name: str = Field(
        description="El nombre del widget objetivo a modificar. Si el prompt contiene exclusiones o negaciones, deduce el objetivo correcto basándote en el contexto proporcionado y copia su nombre EXACTO."
    )
    new_name: str

class UpdateNoteContentTool(BaseToolCall):
    """Herramienta hiper-específica y segura para editar el texto de una nota existente."""
    tool_name: Literal["UpdateNoteContentTool"]
    widget_name: str = Field(
        description="El nombre de la nota objetivo a modificar. Si el prompt contiene exclusiones o negaciones, deduce el objetivo correcto basándote en el contexto proporcionado y copia su nombre EXACTO."
    )
    action: Literal["append", "replace", "clear"]
    content: str = Field(
        default="", 
        description="El texto en Markdown. Obligatoriamente vacío ('') si la action es 'clear'."
    )

ToolCallSchema = Annotated[
    Union[ManageWidgetTool, RenameWidgetTool, UpdateNoteContentTool],
    Discriminator("tool_name")
]

class ToolCallList(RootModel):
    root: List[ToolCallSchema] = Field(
        description="Un array JSON válido que contiene una o más llamadas a herramientas."
    )
