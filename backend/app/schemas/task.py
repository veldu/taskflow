from datetime import date, datetime
from typing import List, Optional

from pydantic import BaseModel, Field
from pydantic.config import ConfigDict

from app.schemas.kanban import KanbanTaskTag


class TaskWorkflowStateRead(BaseModel):
    id: str
    title: str
    color: str
    kind: str


class TaskWorkflowRead(BaseModel):
    id: str
    column_order: List[str]
    columns: dict[str, TaskWorkflowStateRead]
    completion_mode: str = "manual"


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    board_widget_id: str
    column_id: str
    workflow_id: str
    current_state_id: str
    task_type_id: Optional[str] = None
    initiative_id: Optional[str] = None
    allowed_transition_state_ids: List[str] = Field(default_factory=list)
    title: str
    description: str = Field(description="Rich text HTML persisted for the task description.")
    completed: bool = False
    completed_at: Optional[datetime] = None
    due_date: Optional[date] = None
    tags: List[KanbanTaskTag]
    estimate_minutes: Optional[int] = None
    tracked_minutes: int = 0
    workflow: TaskWorkflowRead
    position: int
    created_at: datetime
    updated_at: datetime


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1)
    description: Optional[str] = Field(default=None, description="Rich text HTML for the task description.")
    completed: Optional[bool] = None
    due_date: Optional[date] = None
    tags: Optional[List[KanbanTaskTag]] = None
    workflow_id: Optional[str] = None
    current_state_id: Optional[str] = None
    task_type_id: Optional[str] = None
    initiative_id: Optional[str] = None
    estimate_minutes: Optional[int] = Field(default=None, ge=0)
    tracked_minutes: Optional[int] = Field(default=None, ge=0)


class TaskCreate(BaseModel):
    title: str = Field(min_length=1)
    description: str = Field(default="", description="Rich text HTML for the task description.")
    due_date: Optional[date] = None
    tags: List[KanbanTaskTag] = Field(default_factory=list)
    workflow_id: Optional[str] = None
    task_type_id: Optional[str] = None
    initiative_id: Optional[str] = None
    estimate_minutes: Optional[int] = Field(default=None, ge=0)


class TaskListResponse(BaseModel):
    tasks: List[TaskRead]
