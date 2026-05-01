from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel
from sqlmodel import SQLModel
from app.schemas.page import PageRead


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
    page_id: Optional[str] = None
    layout: Dict[str, Any]
    config: Dict[str, Any]

    # Pydantic v2: use from_attributes en lugar de orm_mode
    model_config = {
        "from_attributes": True,
    }


class WorkspaceRead(SQLModel):
    id: str
    name: str
    description: Optional[str] = None
    is_pinned: bool
    updated_at: datetime
    pages: List[PageRead] = []
    widgets: List[WidgetRead] = []

    model_config = {
        "from_attributes": True,
    }
