from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field
from pydantic.config import ConfigDict


class KanbanTaskTag(BaseModel):
    id: str
    label: str
    color: str


class KanbanTaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    board_widget_id: str
    column_id: str
    title: str
    description: str
    tags: List[KanbanTaskTag]
    position: int
    created_at: datetime
    updated_at: datetime


class KanbanTaskCreate(BaseModel):
    column_id: str
    title: str = Field(min_length=1)
    description: str = ""
    tags: List[KanbanTaskTag] = Field(default_factory=list)


class KanbanTaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1)
    description: Optional[str] = None
    tags: Optional[List[KanbanTaskTag]] = None


class KanbanTaskMove(BaseModel):
    target_column_id: str
    target_index: int = Field(ge=0)


class KanbanTaskListResponse(BaseModel):
    tasks: List[KanbanTaskRead]
