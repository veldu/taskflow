from datetime import datetime
from typing import Any, Dict, List, Literal, Optional, Union, Annotated

from pydantic import BaseModel, Field, Discriminator
from sqlmodel import SQLModel

from app.schemas.workspace import WorkspaceRead


WorkspaceCreationStatus = Literal[
    "interviewing",
    "ready_to_build",
    "building",
    "completed",
    "failed",
    "discarded",
]


class WorkspaceCreationMessage(BaseModel):
    id: str
    role: Literal["system", "user", "assistant"]
    content: str


class WorkspaceSeedPolicy(BaseModel):
    include_example_tasks: bool = True
    include_guidance_notes: bool = True


class WorkspaceCreationModuleBase(BaseModel):
    module_type: str
    name: str
    purpose: str = ""
    layout_role: str = "supporting"


class WorkspaceCreationSeedTask(BaseModel):
    title: str
    description: str = ""
    column_name: Optional[str] = None


class WorkspaceCreationKanbanColumn(BaseModel):
    title: str
    kind: Literal["pending", "active", "done", "cancelled"] = "pending"
    color: Optional[str] = None


class WorkspaceCreationKanbanPayload(BaseModel):
    columns: List[WorkspaceCreationKanbanColumn] = Field(default_factory=list)
    tasks: List[WorkspaceCreationSeedTask] = Field(default_factory=list)


class WorkspaceCreationKanbanModule(WorkspaceCreationModuleBase):
    module_type: Literal["kanban"]
    payload: WorkspaceCreationKanbanPayload = Field(default_factory=WorkspaceCreationKanbanPayload)


class WorkspaceCreationNoteSection(BaseModel):
    heading: str
    body_markdown: str


class WorkspaceCreationNotesPayload(BaseModel):
    sections: List[WorkspaceCreationNoteSection] = Field(default_factory=list)


class WorkspaceCreationNotesModule(WorkspaceCreationModuleBase):
    module_type: Literal["notes"]
    payload: WorkspaceCreationNotesPayload = Field(default_factory=WorkspaceCreationNotesPayload)


class WorkspaceCreationChecklistItem(BaseModel):
    label: str
    completed: bool = False


class WorkspaceCreationChecklistPayload(BaseModel):
    items: List[WorkspaceCreationChecklistItem] = Field(default_factory=list)


class WorkspaceCreationChecklistModule(WorkspaceCreationModuleBase):
    module_type: Literal["checklist"]
    payload: WorkspaceCreationChecklistPayload = Field(default_factory=WorkspaceCreationChecklistPayload)


class WorkspaceCreationTaskListFilters(BaseModel):
    workflowIds: List[str] = Field(default_factory=list)
    taskTypeIds: List[str] = Field(default_factory=list)
    initiativeIds: List[str] = Field(default_factory=list)
    stateTypes: List[str] = Field(default_factory=list)
    stateId: Optional[str] = None
    tagIds: List[str] = Field(default_factory=list)
    completion: str = "all"
    date: str = "all"


class WorkspaceCreationTaskListPayload(BaseModel):
    linked_module_name: Optional[str] = None
    sort: Literal["created_desc", "due_date_asc"] = "due_date_asc"
    filters: WorkspaceCreationTaskListFilters = Field(default_factory=WorkspaceCreationTaskListFilters)


class WorkspaceCreationTaskListModule(WorkspaceCreationModuleBase):
    module_type: Literal["task_list"]
    payload: WorkspaceCreationTaskListPayload = Field(default_factory=WorkspaceCreationTaskListPayload)


class WorkspaceCreationTrackerPayload(BaseModel):
    focus_note: Optional[str] = None


class WorkspaceCreationTrackerModule(WorkspaceCreationModuleBase):
    module_type: Literal["tracker"]
    payload: WorkspaceCreationTrackerPayload = Field(default_factory=WorkspaceCreationTrackerPayload)


class WorkspaceCreationCalendarPayload(BaseModel):
    initial_view: Literal["day", "three_day", "week", "month"] = "week"
    visible_layers: List[Literal["events", "deadlines", "planned", "tracked", "epics"]] = Field(
        default_factory=lambda: ["events", "deadlines", "planned", "tracked", "epics"]
    )
    show_weekends: bool = True


class WorkspaceCreationCalendarModule(WorkspaceCreationModuleBase):
    module_type: Literal["calendar"]
    payload: WorkspaceCreationCalendarPayload = Field(default_factory=WorkspaceCreationCalendarPayload)


WorkspaceCreationModule = Annotated[
    Union[
        WorkspaceCreationKanbanModule,
        WorkspaceCreationNotesModule,
        WorkspaceCreationChecklistModule,
        WorkspaceCreationTaskListModule,
        WorkspaceCreationTrackerModule,
        WorkspaceCreationCalendarModule,
    ],
    Discriminator("module_type"),
]


class WorkspaceCreationBlueprint(BaseModel):
    workspace_name: str
    workspace_goal: str
    seed_policy: WorkspaceSeedPolicy = Field(default_factory=WorkspaceSeedPolicy)
    modules: List[WorkspaceCreationModule] = Field(default_factory=list)


class WorkspaceCreationInterviewResult(BaseModel):
    assistant_message: str
    blueprint_patch: Dict[str, Any] = Field(default_factory=dict)
    missing_info: List[str] = Field(default_factory=list)
    readiness: Literal["needs_more_info", "ready_to_build"] = "needs_more_info"
    reasoning_notes_internal: str = ""


class WorkspaceCreationSessionRead(SQLModel):
    id: str
    status: WorkspaceCreationStatus
    messages: List[WorkspaceCreationMessage]
    blueprint_draft: Dict[str, Any]
    missing_info: List[str]
    created_workspace_id: Optional[str] = None
    can_build: bool = False
    updated_at: datetime


class WorkspaceCreationSessionEnvelope(SQLModel):
    status: Literal["success", "error"]
    session: WorkspaceCreationSessionRead
    error_message: Optional[str] = None


class WorkspaceCreationMessageRequest(BaseModel):
    content: str


class WorkspaceCreationBuildResponse(SQLModel):
    status: Literal["completed", "failed"]
    session: WorkspaceCreationSessionRead
    workspace: Optional[WorkspaceRead] = None
    error_message: Optional[str] = None

