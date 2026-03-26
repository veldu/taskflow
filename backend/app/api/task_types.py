from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.task_type import (
    TaskTypeCreate,
    TaskTypeListResponse,
    TaskTypeRead,
    TaskTypeUpdate,
)
from app.services import task_type_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()


@router.get("/workspaces/{workspace_id}", response_model=TaskTypeListResponse)
async def list_task_types_for_workspace(
    workspace_id: str,
    session: AsyncSession = Depends(get_session),
):
    task_types = await task_type_service.list_workspace_task_types(session, workspace_id)
    return TaskTypeListResponse(task_types=[TaskTypeRead.model_validate(task_type) for task_type in task_types])


@router.post("/workspaces/{workspace_id}", response_model=TaskTypeRead)
async def create_task_type(
    workspace_id: str,
    data: TaskTypeCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task_type = await task_type_service.create_task_type(
            session,
            workspace_id,
            name=data.name,
            icon=data.icon,
            color=data.color,
            default_workflow_id=data.default_workflow_id,
        )
        return TaskTypeRead.model_validate(task_type)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{task_type_id}", response_model=TaskTypeRead)
async def get_task_type(
    task_type_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        task_type = await task_type_service.get_task_type_or_raise(session, task_type_id)
        return TaskTypeRead.model_validate(task_type)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/{task_type_id}", response_model=TaskTypeRead)
async def update_task_type(
    task_type_id: str,
    data: TaskTypeUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task_type = await task_type_service.update_task_type(
            session,
            task_type_id,
            name=data.name,
            icon=data.icon,
            color=data.color,
            default_workflow_id=data.default_workflow_id,
            default_workflow_id_provided="default_workflow_id" in data.model_fields_set,
        )
        return TaskTypeRead.model_validate(task_type)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{task_type_id}")
async def delete_task_type(
    task_type_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await task_type_service.delete_task_type(session, task_type_id)
        return {"status": "success", "task_type_id": task_type_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
