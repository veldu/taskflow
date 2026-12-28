
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.task_serializer import serialize_task, serialize_tasks
from app.db.database import get_session
from app.schemas.kanban import (
    KanbanTaskCreate,
    KanbanTaskListResponse,
    KanbanTaskMove,
    KanbanTaskRead,
    KanbanTaskUpdate,
)
from app.services.kanban_service import (
    KanbanDomainError,
    create_task,
    delete_task,
    list_tasks,
    move_task,
    update_task,
)

router = APIRouter()


@router.get("/{board_widget_id}/tasks", response_model=KanbanTaskListResponse)
async def get_kanban_tasks(
    board_widget_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        tasks = await list_tasks(session, board_widget_id)
        return KanbanTaskListResponse(tasks=await serialize_tasks(session, tasks))
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{board_widget_id}/tasks", response_model=KanbanTaskRead)
async def create_kanban_task(
    board_widget_id: str,
    data: KanbanTaskCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await create_task(
            session=session,
            board_widget_id=board_widget_id,
            column_id=data.column_id,
            title=data.title,
            description=data.description,
            due_date=data.due_date,
            tags=[tag.model_dump() for tag in data.tags],
            task_type_id=data.task_type_id,
        )
        return await serialize_task(session, task)
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/tasks/{task_id}", response_model=KanbanTaskRead)
async def update_kanban_task(
    task_id: str,
    data: KanbanTaskUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await update_task(
            session=session,
            task_id=task_id,
            title=data.title,
            description=data.description,
            completed=data.completed,
            due_date=data.due_date,
            due_date_provided="due_date" in data.model_fields_set,
            tags=[tag.model_dump() for tag in data.tags] if data.tags is not None else None,
            task_type_id=data.task_type_id,
            task_type_id_provided="task_type_id" in data.model_fields_set,
        )
        return await serialize_task(session, task)
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/tasks/{task_id}/move", response_model=KanbanTaskRead)
async def move_kanban_task(
    task_id: str,
    data: KanbanTaskMove,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await move_task(
            session=session,
            task_id=task_id,
            target_column_id=data.target_column_id,
            target_index=data.target_index,
        )
        return await serialize_task(session, task)
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/tasks/{task_id}")
async def delete_kanban_task(
    task_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await delete_task(session, task_id)
        return {"status": "success", "task_id": task_id}
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
