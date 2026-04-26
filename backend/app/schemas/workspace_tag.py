from datetime import datetime

from pydantic import BaseModel, Field
from pydantic.config import ConfigDict


class WorkspaceTagRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    label: str
    color: str
    created_at: datetime
    updated_at: datetime


class WorkspaceTagCreate(BaseModel):
    id: str = Field(default="")
    label: str = Field(min_length=1)
    color: str = "#38bdf8"


class WorkspaceTagListResponse(BaseModel):
    tags: list[WorkspaceTagRead]
