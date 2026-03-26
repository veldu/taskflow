from datetime import datetime
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Task, TaskType, Workflow
from app.services.service_errors import ServiceNotFoundError


def _utcnow() -> datetime:
    return datetime.utcnow()


def _clean_name(raw_name: str) -> str:
    name = raw_name.strip()
    if not name:
        raise ValueError("El nombre no puede estar vacío.")
    return name


async def _validate_default_workflow(
    session: AsyncSession,
    workspace_id: str,
    default_workflow_id: Optional[str],
) -> Optional[str]:
    if default_workflow_id is None:
        return None

    workflow = await session.get(Workflow, default_workflow_id)
    if workflow is None or workflow.workspace_id != workspace_id:
        raise ValueError("El workflow por defecto no existe o no pertenece al workspace.")
    return default_workflow_id


async def get_task_type_or_raise(session: AsyncSession, task_type_id: str) -> TaskType:
    task_type = await session.get(TaskType, task_type_id)
    if task_type is None:
        raise ServiceNotFoundError("Tipo de tarea no encontrado.")
    return task_type


async def list_workspace_task_types(session: AsyncSession, workspace_id: str) -> list[TaskType]:
    result = await session.execute(
        select(TaskType)
        .where(TaskType.workspace_id == workspace_id)
        .order_by(TaskType.updated_at.desc(), TaskType.created_at.desc())
    )
    return list(result.scalars().all())


async def create_task_type(
    session: AsyncSession,
    workspace_id: str,
    *,
    name: str,
    icon: str,
    color: str,
    default_workflow_id: Optional[str],
) -> TaskType:
    now = _utcnow()
    task_type = TaskType(
        workspace_id=workspace_id,
        name=_clean_name(name),
        icon=(icon or "square").strip() or "square",
        color=(color or "#64748b").strip() or "#64748b",
        default_workflow_id=await _validate_default_workflow(session, workspace_id, default_workflow_id),
        created_at=now,
        updated_at=now,
    )
    session.add(task_type)
    await session.commit()
    await session.refresh(task_type)
    return task_type


async def update_task_type(
    session: AsyncSession,
    task_type_id: str,
    *,
    name: Optional[str] = None,
    icon: Optional[str] = None,
    color: Optional[str] = None,
    default_workflow_id: Optional[str] = None,
    default_workflow_id_provided: bool = False,
) -> TaskType:
    task_type = await get_task_type_or_raise(session, task_type_id)

    if name is not None:
        task_type.name = _clean_name(name)
    if icon is not None:
        task_type.icon = icon.strip() or "square"
    if color is not None:
        task_type.color = color.strip() or "#64748b"
    if default_workflow_id_provided:
        task_type.default_workflow_id = await _validate_default_workflow(
            session,
            task_type.workspace_id,
            default_workflow_id,
        )

    task_type.updated_at = _utcnow()
    session.add(task_type)
    await session.commit()
    await session.refresh(task_type)
    return task_type


async def delete_task_type(session: AsyncSession, task_type_id: str) -> None:
    task_type = await get_task_type_or_raise(session, task_type_id)

    task_result = await session.execute(
        select(Task).where(Task.task_type_id == task_type_id)
    )
    if task_result.scalars().first() is not None:
        raise ValueError("No se puede borrar un tipo de tarea que ya está asignado a tareas.")

    await session.delete(task_type)
    await session.commit()
