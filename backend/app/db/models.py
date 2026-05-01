import uuid
from datetime import date, datetime
from typing import Optional, List, Dict, Any
from sqlmodel import SQLModel, Field, Relationship, select
from sqlalchemy import Column, JSON, event, inspect as sa_inspect
from sqlalchemy.orm import Session

# --- WORKSPACE ---
class Workspace(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    name: str = Field(index=True)
    description: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    
    is_pinned: bool = Field(default=False) 
    
    metadata_config: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    pages: List["Page"] = Relationship(
        back_populates="workspace",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    widgets: List["Widget"] = Relationship(
        back_populates="workspace", 
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    chat_history: List["ChatHistory"] = Relationship(
        back_populates="workspace",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "ChatHistory.created_at"}
    )
    creation_sessions: List["WorkspaceCreationSession"] = Relationship(
        back_populates="created_workspace",
    )


# --- CHAT HISTORY ---
class ChatHistory(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    user_prompt: str
    ai_action: str = Field(description="JSON summary of tool call, e.g. {'tool': 'UpdateNoteTool', 'target': 'Patria'}")
    assistant_response: Optional[str] = Field(default=None, description="Raw LLM JSON response text, used as assistant turn in multi-turn history")
    created_at: datetime = Field(default_factory=datetime.utcnow)

    workspace: Optional[Workspace] = Relationship(back_populates="chat_history")


class WorkspaceCreationSession(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    status: str = Field(default="interviewing", index=True)
    messages_json: List[Dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    blueprint_draft_json: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    missing_info_json: List[str] = Field(default_factory=list, sa_column=Column(JSON))
    created_workspace_id: Optional[str] = Field(default=None, foreign_key="workspace.id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    created_workspace: Optional[Workspace] = Relationship(back_populates="creation_sessions")


class AppSetting(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: Optional[str] = Field(default=None)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class WorkspaceTag(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    label: str = Field(index=True)
    color: str = Field(default="#38bdf8")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class Page(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    parent_page_id: Optional[str] = Field(default=None, foreign_key="page.id", index=True)
    kind: str = Field(default="whiteboard", index=True)
    title: str = Field(default="Untitled Page")
    icon: Optional[str] = Field(default=None)
    position: int = Field(default=0, index=True)
    archived_at: Optional[datetime] = Field(default=None, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    workspace: Optional[Workspace] = Relationship(back_populates="pages")
    document_state: Optional["PageDocumentState"] = Relationship(
        sa_relationship_kwargs={"uselist": False}
    )


class PageDocumentState(SQLModel, table=True):
    page_id: str = Field(primary_key=True, foreign_key="page.id")
    content: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    presentation: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)



# --- WIDGET ---
class Widget(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    page_id: Optional[str] = Field(default=None, foreign_key="page.id", index=True)
    type: str = Field(index=True) # ej: "kanban", "notes"
    name: str = Field(default="Nuevo Widget")
    
    # Columnas Documentales (JSON)
    # layout: {x, y, w, h, zIndex}
    layout: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    # config: widget-owned document payload. Notes persist TipTap HTML in config.content.
    config: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    
    # Timestamps para purga automática
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    
    # Soft Delete flag
    is_archived: bool = Field(default=False, index=True)
    
    # Relación inversa
    workspace: Optional[Workspace] = Relationship(back_populates="widgets")


class Workflow(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    name: str = Field(default="Workflow")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class WorkflowState(SQLModel, table=True):
    id: str = Field(primary_key=True)
    workflow_id: str = Field(foreign_key="workflow.id", index=True)
    name: str
    color: str = Field(default="#94a3b8")
    position: int = Field(default=0, index=True)
    category: str = Field(default="pending")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class WorkflowTransition(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workflow_id: str = Field(foreign_key="workflow.id", index=True)
    from_state_id: str = Field(foreign_key="workflowstate.id", index=True)
    to_state_id: str = Field(foreign_key="workflowstate.id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class TaskType(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    name: str = Field(default="Task Type")
    icon: str = Field(default="square")
    color: str = Field(default="#64748b")
    default_workflow_id: Optional[str] = Field(default=None, foreign_key="workflow.id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class Task(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    workflow_id: str = Field(foreign_key="workflow.id", index=True)
    current_state_id: str = Field(foreign_key="workflowstate.id", index=True)
    task_type_id: Optional[str] = Field(default=None, foreign_key="tasktype.id", index=True)
    initiative_id: Optional[str] = Field(default=None, foreign_key="initiative.id", index=True)
    title: str = Field(default="Nueva tarea")
    description: str = Field(default="")
    completed: bool = Field(default=False, index=True)
    completed_at: Optional[datetime] = Field(default=None)
    due_date: Optional[date] = Field(default=None, index=True)
    tags: List[Dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    estimate_minutes: Optional[int] = Field(default=None)
    tracked_minutes: int = Field(default=0)
    position: int = Field(default=1000, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    @property
    def board_widget_id(self) -> str:
        return self.workflow_id

    @property
    def column_id(self) -> str:
        return self.current_state_id


class Event(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    title: str = Field(default="New event")
    description: str = Field(default="")
    starts_at: datetime = Field(index=True)
    ends_at: datetime = Field(index=True)
    all_day: bool = Field(default=False, index=True)
    timezone: str = Field(default="UTC")
    color: Optional[str] = Field(default=None)
    location: Optional[str] = Field(default=None)
    status: str = Field(default="confirmed", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class TaskTimeEntry(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    task_id: str = Field(foreign_key="task.id", index=True)
    started_at: datetime = Field(index=True)
    ended_at: Optional[datetime] = Field(default=None, index=True)
    source: str = Field(default="tracker", index=True)
    notes: str = Field(default="")
    metadata_payload: Dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column("metadata", JSON),
    )
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class TaskScheduleBlock(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    task_id: str = Field(foreign_key="task.id", index=True)
    starts_at: datetime = Field(index=True)
    ends_at: datetime = Field(index=True)
    all_day: bool = Field(default=False, index=True)
    status: str = Field(default="planned", index=True)
    source: str = Field(default="manual", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class Initiative(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    title: str = Field(default="New initiative")
    description: str = Field(default="")
    color: Optional[str] = Field(default=None)
    status: str = Field(default="active", index=True)
    target_date: Optional[date] = Field(default=None, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class KanbanTask(SQLModel, table=True):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    workspace_id: str = Field(foreign_key="workspace.id", index=True)
    board_widget_id: str = Field(foreign_key="widget.id", index=True)
    column_id: str = Field(index=True)
    title: str = Field(default="Nueva tarea")
    # Contract target: rich text HTML for the task body.
    description: str = Field(default="")
    due_date: Optional[date] = Field(default=None, index=True)
    tags: List[Dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    position: int = Field(default=1000, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    @property
    def current_state_id(self) -> str:
        return self.column_id

    @property
    def workflow_id(self) -> str:
        return self.board_widget_id


_TRACKED_MINUTES_TASK_IDS_KEY = "tracked_minutes_task_ids"


def _collect_time_entry_task_ids(entry: TaskTimeEntry) -> set[str]:
    task_ids: set[str] = set()
    if entry.task_id:
        task_ids.add(entry.task_id)

    state = sa_inspect(entry)
    history = state.attrs.task_id.history
    for task_id in history.deleted:
        if task_id:
            task_ids.add(task_id)

    return task_ids


@event.listens_for(Session, "before_flush")
def _queue_tracked_minutes_recalculation(session: Session, flush_context, instances) -> None:
    tracked_task_ids = session.info.setdefault(_TRACKED_MINUTES_TASK_IDS_KEY, set())
    for collection in (session.new, session.dirty, session.deleted):
        for candidate in collection:
            if isinstance(candidate, TaskTimeEntry):
                tracked_task_ids.update(_collect_time_entry_task_ids(candidate))


@event.listens_for(Session, "after_flush_postexec")
def _sync_task_tracked_minutes_after_time_entry_flush(session: Session, flush_context) -> None:
    tracked_task_ids = session.info.pop(_TRACKED_MINUTES_TASK_IDS_KEY, None)
    if not tracked_task_ids:
        return

    now = datetime.utcnow()
    for task_id in tracked_task_ids:
        task = session.get(Task, task_id)
        if task is None or sa_inspect(task).deleted:
            continue

        entries = session.execute(
            select(TaskTimeEntry)
            .where(TaskTimeEntry.task_id == task_id)
            .order_by(TaskTimeEntry.started_at.asc(), TaskTimeEntry.created_at.asc())
        ).scalars().all()

        tracked_minutes = 0
        for entry in entries:
            if entry.ended_at is None:
                continue
            duration_seconds = (entry.ended_at - entry.started_at).total_seconds()
            if duration_seconds > 0:
                tracked_minutes += int(duration_seconds // 60)

        task.tracked_minutes = tracked_minutes
        task.updated_at = now
        session.add(task)
