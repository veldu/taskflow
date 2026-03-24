from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field
from pydantic.config import ConfigDict


WorkflowMode = Literal["implicit", "reusable"]
WorkflowStateCategory = Literal["pending", "active", "done", "cancelled"]


class WorkflowStateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workflow_id: str
    name: str
    color: str
    position: int
    category: WorkflowStateCategory
    created_at: datetime
    updated_at: datetime


class WorkflowTransitionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workflow_id: str
    from_state_id: str
    to_state_id: str
    created_at: datetime
    updated_at: datetime


class WorkflowRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    mode: WorkflowMode
    states: list[WorkflowStateRead] = Field(default_factory=list)
    transitions: list[WorkflowTransitionRead] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class WorkflowCreate(BaseModel):
    name: str = Field(min_length=1)


class WorkflowUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1)


class WorkflowStateCreate(BaseModel):
    id: Optional[str] = None
    name: str = Field(min_length=1)
    color: str = "#94a3b8"
    position: Optional[int] = Field(default=None, ge=0)
    category: WorkflowStateCategory = "pending"


class WorkflowStateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1)
    color: Optional[str] = None
    position: Optional[int] = Field(default=None, ge=0)
    category: Optional[WorkflowStateCategory] = None


class WorkflowTransitionCreate(BaseModel):
    from_state_id: str
    to_state_id: str


class WorkflowTransitionUpdate(BaseModel):
    from_state_id: Optional[str] = None
    to_state_id: Optional[str] = None


class WorkflowListResponse(BaseModel):
    workflows: list[WorkflowRead]
