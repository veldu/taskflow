from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Task, WorkspaceTag
from app.services.service_errors import ServiceNotFoundError


def _utcnow() -> datetime:
    return datetime.utcnow()


async def list_workspace_tags(session: AsyncSession, workspace_id: str) -> list[WorkspaceTag]:
    result = await session.execute(
        select(WorkspaceTag)
        .where(WorkspaceTag.workspace_id == workspace_id)
        .order_by(WorkspaceTag.label)
    )
    return list(result.scalars().all())


async def create_workspace_tag(
    session: AsyncSession,
    workspace_id: str,
    *,
    tag_id: str,
    label: str,
    color: str,
) -> WorkspaceTag:
    label = label.strip()
    if not label:
        raise ValueError("El nombre del tag no puede estar vacío.")

    existing = await session.execute(
        select(WorkspaceTag).where(
            WorkspaceTag.workspace_id == workspace_id,
            WorkspaceTag.label == label,
        )
    )
    if existing.scalars().first() is not None:
        raise ValueError(f"Ya existe un tag con el nombre '{label}' en este workspace.")

    import uuid
    now = _utcnow()
    tag = WorkspaceTag(
        id=tag_id if tag_id else str(uuid.uuid4()),
        workspace_id=workspace_id,
        label=label,
        color=color or "#38bdf8",
        created_at=now,
        updated_at=now,
    )
    session.add(tag)
    await session.commit()
    await session.refresh(tag)
    return tag


async def delete_workspace_tag(session: AsyncSession, tag_id: str) -> None:
    tag = await session.get(WorkspaceTag, tag_id)
    if tag is None:
        raise ServiceNotFoundError("Tag no encontrado.")

    label_lower = tag.label.strip().lower()
    tasks_result = await session.execute(
        select(Task).where(Task.workspace_id == tag.workspace_id)
    )
    tasks = list(tasks_result.scalars().all())
    for task in tasks:
        updated_tags = [t for t in (task.tags or []) if str(t.get("label", "")).strip().lower() != label_lower]
        if len(updated_tags) != len(task.tags or []):
            task.tags = updated_tags
            task.updated_at = _utcnow()
            session.add(task)

    await session.delete(tag)
    await session.commit()
