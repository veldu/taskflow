from datetime import date, datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field
from pydantic.config import ConfigDict


class EventCreate(BaseModel):
    title: str = Field(min_length=1)
    description: str = ""
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = "UTC"
    color: Optional[str] = None
    location: Optional[str] = None
    status: str = "confirmed"


class EventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1)
    description: Optional[str] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    all_day: Optional[bool] = None
    timezone: Optional[str] = None
    color: Optional[str] = None
    location: Optional[str] = None
    status: Optional[str] = None


class EventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    title: str
    description: str
    starts_at: datetime
    ends_at: datetime
    all_day: bool
    timezone: str
    color: Optional[str] = None
    location: Optional[str] = None
    status: str
    created_at: datetime
    updated_at: datetime


class TaskTimeEntryCreate(BaseModel):
    started_at: datetime
    ended_at: Optional[datetime] = None
    source: str = "tracker"
    notes: str = ""
    metadata: Dict[str, Any] = Field(default_factory=dict)


class TaskTimeEntryUpdate(BaseModel):
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    source: Optional[str] = None
    notes: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


class TaskTimeEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    task_id: str
    task_title: str
    initiative_id: Optional[str] = None
    started_at: datetime
    ended_at: Optional[datetime] = None
    source: str
    notes: str
    metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class TaskScheduleBlockCreate(BaseModel):
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    status: str = "planned"
    source: str = "manual"


class TaskScheduleBlockUpdate(BaseModel):
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    all_day: Optional[bool] = None
    status: Optional[str] = None
    source: Optional[str] = None


class TaskScheduleBlockRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    task_id: str
    task_title: str
    initiative_id: Optional[str] = None
    starts_at: datetime
    ends_at: datetime
    all_day: bool
    status: str
    source: str
    created_at: datetime
    updated_at: datetime


class InitiativeCreate(BaseModel):
    title: str = Field(min_length=1)
    description: str = ""
    color: Optional[str] = None
    status: str = "active"
    target_date: Optional[date] = None


class InitiativeUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1)
    description: Optional[str] = None
    color: Optional[str] = None
    status: Optional[str] = None
    target_date: Optional[date] = None


class InitiativeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    title: str
    description: str
    color: Optional[str] = None
    status: str
    target_date: Optional[date] = None
    progress: float = 0
    total_task_count: int = 0
    completed_task_count: int = 0
    total_estimate_minutes: int = 0
    total_tracked_minutes: int = 0
    created_at: datetime
    updated_at: datetime


class DeadlineRead(BaseModel):
    id: str
    workspace_id: str
    task_id: str
    task_title: str
    initiative_id: Optional[str] = None
    due_date: date
    completed: bool


class CalendarRangeResponse(BaseModel):
    events: List[EventRead]
    deadlines: List[DeadlineRead]
    schedule_blocks: List[TaskScheduleBlockRead]
    time_entries: List[TaskTimeEntryRead]
    active_time_entry: Optional[TaskTimeEntryRead] = None


class InitiativeListResponse(BaseModel):
    initiatives: List[InitiativeRead]
