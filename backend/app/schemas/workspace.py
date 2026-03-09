from typing import Any, Dict, List, Optional

from pydantic import BaseModel
from sqlmodel import SQLModel


class WorkspaceCreate(BaseModel):
    """Esquema de validación para la creación de un nuevo Workspace"""
    name: str = "Espacio de Trabajo"
    description: Optional[str] = None


class WorkspaceUpdate(BaseModel):
    name: Optional[str] = None
    is_pinned: Optional[bool] = None


class WidgetRead(SQLModel):
    id: str
    type: str
    name: str
    workspace_id: str
    layout: Dict[str, Any]
    config: Dict[str, Any]

    class Config:
        orm_mode = True


class WorkspaceRead(SQLModel):
    id: str
    name: str
    description: Optional[str] = None
    is_pinned: bool
    widgets: List[WidgetRead] = []

    class Config:
        orm_mode = True
