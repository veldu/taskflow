from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel
from sqlmodel import SQLModel


class PageCreate(BaseModel):
    workspace_id: str
    kind: str
    title: str
    icon: Optional[str] = None
    parent_page_id: Optional[str] = None


class PageUpdate(BaseModel):
    title: Optional[str] = None
    icon: Optional[str] = None
    parent_page_id: Optional[str] = None
    position: Optional[int] = None
    archived: Optional[bool] = None
    document_content: Optional[Dict[str, Any]] = None
    document_presentation: Optional[Dict[str, Any]] = None


class PageDocumentStateRead(SQLModel):
    page_id: str
    content: Dict[str, Any]
    presentation: Dict[str, Any]

    model_config = {
        "from_attributes": True,
    }


class PageRead(SQLModel):
    id: str
    workspace_id: str
    parent_page_id: Optional[str] = None
    kind: str
    title: str
    icon: Optional[str] = None
    position: int
    archived_at: Optional[datetime] = None
    updated_at: datetime
    document_state: Optional[PageDocumentStateRead] = None

    model_config = {
        "from_attributes": True,
    }


class PageReorderItem(BaseModel):
    id: str
    position: int
    parent_page_id: Optional[str] = None


class PageReorderRequest(BaseModel):
    items: List[PageReorderItem]
