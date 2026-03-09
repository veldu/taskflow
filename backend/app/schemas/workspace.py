from pydantic import BaseModel
from typing import Optional

class WorkspaceCreate(BaseModel):
    """Esquema de validación para la creación de un nuevo Workspace"""
    name: str = "Espacio de Trabajo"
    description: Optional[str] = None

class WorkspaceUpdate(BaseModel):
    name: Optional[str] = None
    is_pinned: Optional[bool] = None