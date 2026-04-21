from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.task import TaskCreate, TaskListResponse, TaskRead, TaskUpdate
from app.services import kanban_service
from app.services.service_errors import ServiceNotFoundError
from app.services import task_service

router = APIRouter()


async def to_task_read(session: AsyncSession, task, workflow_cache: Optional[dict[str, dict]] = None) -> TaskRead:
    allowed_transition_state_ids = await kanban_service.list_allowed_transition_state_ids(
        session,
        task.workflow_id,
        task.current_state_id,
    )
    if workflow_cache is not None and task.workflow_id in workflow_cache:
        workflow = workflow_cache[task.workflow_id]
    else:
        workflow = await kanban_service.get_workflow_presentation(
            session,
            task.workspace_id,
            task.workflow_id,
        )
        if workflow_cache is not None:
            workflow_cache[task.workflow_id] = workflow

    return TaskRead.model_validate(
        {
            "id": task.id,
            "workspace_id": task.workspace_id,
            "board_widget_id": task.board_widget_id,
            "column_id": task.column_id,
            "workflow_id": task.workflow_id,
            "current_state_id": task.current_state_id,
            "task_type_id": task.task_type_id,
            "initiative_id": task.initiative_id,
            "allowed_transition_state_ids": allowed_transition_state_ids,
            "title": task.title,
            "description": task.description,
            "completed": kanban_service.resolve_task_completed_value(task, workflow),
            "completed_at": task.completed_at,
            "due_date": task.due_date,
            "tags": task.tags,
            "estimate_minutes": task.estimate_minutes,
            "tracked_minutes": task.tracked_minutes,
            "workflow": workflow,
            "position": task.position,
            "created_at": task.created_at,
            "updated_at": task.updated_at,
        }
    )


@router.get("/workspaces/{workspace_id}", response_model=TaskListResponse)
async def list_tasks_for_workspace(
    workspace_id: str,
    session: AsyncSession = Depends(get_session),
):
    tasks = await task_service.list_workspace_tasks(session, workspace_id)
    workflow_cache: dict[str, dict] = {}
    return TaskListResponse(tasks=[await to_task_read(session, task, workflow_cache) for task in tasks])


@router.post("/workspaces/{workspace_id}", response_model=TaskRead)
async def create_task_for_workspace(
    workspace_id: str,
    data: TaskCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await task_service.create_task(
            session,
            workspace_id,
            title=data.title,
            description=data.description,
            due_date=data.due_date,
            tags=[tag.model_dump() for tag in data.tags],
            workflow_id=data.workflow_id,
            task_type_id=data.task_type_id,
            initiative_id=data.initiative_id,
            estimate_minutes=data.estimate_minutes,
        )
        return await to_task_read(session, task)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{task_id}", response_model=TaskRead)
async def get_task(
    task_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await task_service.get_task_or_raise(session, task_id)
        return await to_task_read(session, task)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/{task_id}", response_model=TaskRead)
async def update_task(
    task_id: str,
    data: TaskUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await task_service.update_task(
            session,
            task_id,
            title=data.title,
            description=data.description,
            completed=data.completed,
            due_date=data.due_date,
            due_date_provided="due_date" in data.model_fields_set,
            tags=[tag.model_dump() for tag in data.tags] if data.tags is not None else None,
            workflow_id=data.workflow_id,
            workflow_id_provided="workflow_id" in data.model_fields_set,
            current_state_id=data.current_state_id,
            task_type_id=data.task_type_id,
            task_type_id_provided="task_type_id" in data.model_fields_set,
            initiative_id=data.initiative_id,
            initiative_id_provided="initiative_id" in data.model_fields_set,
            estimate_minutes=data.estimate_minutes,
            tracked_minutes=data.tracked_minutes,
        )
        return await to_task_read(session, task)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
