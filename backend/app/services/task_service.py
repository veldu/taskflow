from datetime import date, datetime
from typing import List, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Task, WorkflowState
from app.services import kanban_service
from app.services.service_errors import ServiceNotFoundError


def _utcnow() -> datetime:
    return datetime.utcnow()


async def get_task_or_raise(session: AsyncSession, task_id: str) -> Task:
    task = await session.get(Task, task_id)
    if not task:
        raise ServiceNotFoundError("Tarea no encontrada")
    return task


async def list_workspace_tasks(session: AsyncSession, workspace_id: str) -> List[Task]:
    result = await session.execute(
        select(Task)
        .where(Task.workspace_id == workspace_id)
        .order_by(Task.updated_at.desc(), Task.created_at.desc())
    )
    return list(result.scalars().all())


async def update_task(
    session: AsyncSession,
    task_id: str,
    *,
    title: Optional[str] = None,
    description: Optional[str] = None,
    completed: Optional[bool] = None,
    due_date: Optional[date] = None,
    due_date_provided: bool = False,
    tags: Optional[list[dict[str, str]]] = None,
    current_state_id: Optional[str] = None,
    estimate_minutes: Optional[int] = None,
    tracked_minutes: Optional[int] = None,
) -> Task:
    task = await get_task_or_raise(session, task_id)

    if title is not None:
        clean_title = title.strip()
        if not clean_title:
            raise ValueError("El título de la tarea no puede estar vacío.")
        task.title = clean_title

    if description is not None:
        task.description = description

    if completed is not None:
        task.completed = completed

    if due_date_provided:
        task.due_date = due_date

    if tags is not None:
        task.tags = tags

    if estimate_minutes is not None:
        task.estimate_minutes = estimate_minutes

    if tracked_minutes is not None:
        task.tracked_minutes = tracked_minutes

    if current_state_id is not None:
        next_state = await session.get(WorkflowState, current_state_id)
        if not next_state or next_state.workflow_id != task.workflow_id:
            raise ValueError("El estado indicado no pertenece al workflow de la tarea.")
        if current_state_id != task.current_state_id:
            can_transition = await kanban_service.can_transition_to(
                session,
                task.workflow_id,
                task.current_state_id,
                current_state_id,
            )
            if not can_transition:
                raise ValueError("La transición indicada no está permitida en este workflow.")
        task.current_state_id = current_state_id

    task.updated_at = _utcnow()
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return task
