
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.task_serializer import serialize_task, serialize_tasks
from app.db.database import get_session
from app.schemas.task import TaskCreate, TaskListResponse, TaskRead, TaskUpdate
from app.services import task_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()


@router.get("/workspaces/{workspace_id}", response_model=TaskListResponse)
async def list_tasks_for_workspace(
    workspace_id: str,
    session: AsyncSession = Depends(get_session),
):
    tasks = await task_service.list_workspace_tasks(session, workspace_id)
    return TaskListResponse(tasks=await serialize_tasks(session, tasks))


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
        return await serialize_task(session, task)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{task_id}", response_model=TaskRead)
async def get_task(
    task_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await task_service.get_task_or_raise(session, task_id)
        return await serialize_task(session, task)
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
        return await serialize_task(session, task)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
