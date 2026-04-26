from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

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
    get_workflow_presentation,
    list_allowed_transition_state_ids,
    list_tasks,
    move_task,
    resolve_task_completed_value,
    update_task,
)

router = APIRouter()


async def to_kanban_task_read(session: AsyncSession, task, workflow_cache: Optional[dict[str, dict]] = None) -> KanbanTaskRead:
    allowed_transition_state_ids = await list_allowed_transition_state_ids(
        session,
        task.workflow_id,
        task.current_state_id,
    )
    if workflow_cache is not None and task.workflow_id in workflow_cache:
        workflow = workflow_cache[task.workflow_id]
    else:
        workflow = await get_workflow_presentation(
            session,
            task.workspace_id,
            task.workflow_id,
        )
        if workflow_cache is not None:
            workflow_cache[task.workflow_id] = workflow
    return KanbanTaskRead.model_validate(
        {
            "id": task.id,
            "workspace_id": task.workspace_id,
            "board_widget_id": task.board_widget_id,
            "column_id": task.column_id,
            "current_state_id": task.current_state_id,
            "workflow_id": task.workflow_id,
            "task_type_id": task.task_type_id,
            "initiative_id": task.initiative_id,
            "allowed_transition_state_ids": allowed_transition_state_ids,
            "title": task.title,
            "description": task.description,
            "completed": resolve_task_completed_value(task, workflow),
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


@router.get("/{board_widget_id}/tasks", response_model=KanbanTaskListResponse)
async def get_kanban_tasks(
    board_widget_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        tasks = await list_tasks(session, board_widget_id)
        workflow_cache: dict[str, dict] = {}
        return KanbanTaskListResponse(tasks=[await to_kanban_task_read(session, task, workflow_cache) for task in tasks])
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
        return await to_kanban_task_read(session, task)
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
        return await to_kanban_task_read(session, task)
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
        return await to_kanban_task_read(session, task)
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
