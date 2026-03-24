from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.task import TaskListResponse, TaskRead, TaskUpdate
from app.services import kanban_service
from app.services.service_errors import ServiceNotFoundError
from app.services import task_service

router = APIRouter()


async def to_task_read(session: AsyncSession, task) -> TaskRead:
    allowed_transition_state_ids = await kanban_service.list_allowed_transition_state_ids(
        session,
        task.workflow_id,
        task.current_state_id,
    )
    return TaskRead.model_validate(
        {
            "id": task.id,
            "workspace_id": task.workspace_id,
            "board_widget_id": task.board_widget_id,
            "column_id": task.column_id,
            "workflow_id": task.workflow_id,
            "current_state_id": task.current_state_id,
            "allowed_transition_state_ids": allowed_transition_state_ids,
            "title": task.title,
            "description": task.description,
            "completed": task.completed,
            "due_date": task.due_date,
            "tags": task.tags,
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
    return TaskListResponse(tasks=[await to_task_read(session, task) for task in tasks])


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
            current_state_id=data.current_state_id,
        )
        return await to_task_read(session, task)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
