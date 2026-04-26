from datetime import date, datetime
from typing import List, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Initiative, Task, TaskType, Workflow, WorkflowState
from app.services import kanban_service
from app.services import workflow_service
from app.services.service_errors import ServiceNotFoundError


def _utcnow() -> datetime:
    return datetime.utcnow()


async def _get_task_type_for_workspace(
    session: AsyncSession,
    workspace_id: str,
    task_type_id: Optional[str],
) -> Optional[TaskType]:
    if task_type_id is None:
        return None

    task_type = await session.get(TaskType, task_type_id)
    if not task_type or task_type.workspace_id != workspace_id:
        raise ValueError("El tipo de tarea indicado no pertenece al workspace.")
    return task_type


async def _get_workflow_for_workspace(
    session: AsyncSession,
    workspace_id: str,
    workflow_id: str,
) -> Workflow:
    workflow = await session.get(Workflow, workflow_id)
    if not workflow or workflow.workspace_id != workspace_id:
        raise ValueError("El workflow indicado no pertenece al workspace.")
    return workflow


async def _get_initiative_for_workspace(
    session: AsyncSession,
    workspace_id: str,
    initiative_id: Optional[str],
) -> Optional[Initiative]:
    if initiative_id is None:
        return None

    initiative = await session.get(Initiative, initiative_id)
    if not initiative or initiative.workspace_id != workspace_id:
        raise ValueError("La initiative indicada no pertenece al workspace.")
    return initiative


async def _get_initial_state_for_workflow(
    session: AsyncSession,
    workflow_id: str,
) -> WorkflowState:
    initial_state_result = await session.execute(
        select(WorkflowState)
        .where(WorkflowState.workflow_id == workflow_id)
        .order_by(WorkflowState.position.asc(), WorkflowState.created_at.asc())
    )
    initial_state = initial_state_result.scalars().first()
    if initial_state is None:
        raise ValueError("El workflow indicado no tiene estados disponibles.")
    return initial_state


async def _get_next_position_for_state(
    session: AsyncSession,
    workflow_id: str,
    state_id: str,
) -> int:
    position_result = await session.execute(
        select(Task)
        .where(
            Task.workflow_id == workflow_id,
            Task.current_state_id == state_id,
        )
        .order_by(Task.position.desc(), Task.created_at.desc())
    )
    last_task_in_state = position_result.scalars().first()
    return (last_task_in_state.position + 1000) if last_task_in_state else 1000


async def _move_task_to_workflow_initial_state(
    session: AsyncSession,
    task: Task,
    workflow_id: str,
) -> None:
    await _get_workflow_for_workspace(session, task.workspace_id, workflow_id)
    initial_state = await _get_initial_state_for_workflow(session, workflow_id)

    task.workflow_id = workflow_id
    task.current_state_id = initial_state.id
    task.position = await _get_next_position_for_state(session, workflow_id, initial_state.id)


async def _move_task_to_workflow_state(
    session: AsyncSession,
    task: Task,
    workflow_id: str,
    state_id: str,
) -> None:
    await _get_workflow_for_workspace(session, task.workspace_id, workflow_id)
    next_state = await session.get(WorkflowState, state_id)
    if not next_state or next_state.workflow_id != workflow_id:
        raise ValueError("El estado indicado no pertenece al workflow de destino.")

    task.workflow_id = workflow_id
    task.current_state_id = next_state.id
    task.position = await _get_next_position_for_state(session, workflow_id, next_state.id)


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


async def create_task(
    session: AsyncSession,
    workspace_id: str,
    *,
    title: str,
    description: str = "",
    due_date: Optional[date] = None,
    tags: Optional[list[dict[str, str]]] = None,
    workflow_id: Optional[str] = None,
    task_type_id: Optional[str] = None,
    initiative_id: Optional[str] = None,
    estimate_minutes: Optional[int] = None,
) -> Task:
    clean_title = title.strip()
    if not clean_title:
        raise ValueError("El título de la tarea no puede estar vacío.")

    task_type = await _get_task_type_for_workspace(session, workspace_id, task_type_id)
    initiative = await _get_initiative_for_workspace(session, workspace_id, initiative_id)

    resolved_workflow_id = workflow_id or (task_type.default_workflow_id if task_type else None)
    if resolved_workflow_id is None:
        simple_tasks_workflow = await workflow_service.ensure_simple_tasks_workflow(session, workspace_id)
        resolved_workflow_id = simple_tasks_workflow.id

    await _get_workflow_for_workspace(session, workspace_id, resolved_workflow_id)
    initial_state = await _get_initial_state_for_workflow(session, resolved_workflow_id)
    next_position = await _get_next_position_for_state(session, resolved_workflow_id, initial_state.id)

    now = _utcnow()
    task = Task(
        workspace_id=workspace_id,
        workflow_id=resolved_workflow_id,
        current_state_id=initial_state.id,
        task_type_id=task_type.id if task_type else None,
        initiative_id=initiative.id if initiative else None,
        title=clean_title,
        description=description,
        due_date=due_date,
        tags=kanban_service.normalize_tags(tags),
        estimate_minutes=estimate_minutes,
        position=next_position,
        created_at=now,
        updated_at=now,
    )
    await kanban_service.sync_task_completed_field(session, task)
    if task.completed:
        task.completed_at = now
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return task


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
    workflow_id: Optional[str] = None,
    workflow_id_provided: bool = False,
    current_state_id: Optional[str] = None,
    task_type_id: Optional[str] = None,
    task_type_id_provided: bool = False,
    initiative_id: Optional[str] = None,
    initiative_id_provided: bool = False,
    estimate_minutes: Optional[int] = None,
    tracked_minutes: Optional[int] = None,
) -> Task:
    task = await get_task_or_raise(session, task_id)
    was_completed = task.completed
    workflow_migrated = False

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

    next_task_type: Optional[TaskType] = None
    if task_type_id_provided:
        if task_type_id is None:
            task.task_type_id = None
        else:
            next_task_type = await _get_task_type_for_workspace(session, task.workspace_id, task_type_id)
            task.task_type_id = next_task_type.id

    if initiative_id_provided:
        if initiative_id is None:
            task.initiative_id = None
        else:
            initiative = await _get_initiative_for_workspace(session, task.workspace_id, initiative_id)
            task.initiative_id = initiative.id

    target_workflow_id: Optional[str] = None
    if workflow_id_provided:
        if workflow_id is None:
            raise ValueError("Hace falta indicar un workflow válido.")
        if workflow_id != task.workflow_id:
            target_workflow_id = workflow_id
    elif (
        next_task_type is not None
        and next_task_type.default_workflow_id is not None
        and next_task_type.default_workflow_id != task.workflow_id
    ):
        target_workflow_id = next_task_type.default_workflow_id

    if target_workflow_id is not None:
        if current_state_id is not None:
            await _move_task_to_workflow_state(session, task, target_workflow_id, current_state_id)
        else:
            await _move_task_to_workflow_initial_state(session, task, target_workflow_id)
        workflow_migrated = True

    if estimate_minutes is not None:
        task.estimate_minutes = estimate_minutes

    if tracked_minutes is not None:
        task.tracked_minutes = tracked_minutes

    if current_state_id is not None and not workflow_migrated:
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

    await kanban_service.sync_task_completed_field(session, task)
    now = _utcnow()
    kanban_service.sync_task_completed_at(task, was_completed, now)
    task.updated_at = now
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return task
