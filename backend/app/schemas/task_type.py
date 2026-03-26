from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field
from pydantic.config import ConfigDict


class TaskTypeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    icon: str
    color: str
    default_workflow_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class TaskTypeCreate(BaseModel):
    name: str = Field(min_length=1)
    icon: str = "square"
    color: str = "#64748b"
    default_workflow_id: Optional[str] = None


class TaskTypeUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1)
    icon: Optional[str] = None
    color: Optional[str] = None
    default_workflow_id: Optional[str] = None


class TaskTypeListResponse(BaseModel):
    task_types: list[TaskTypeRead]
