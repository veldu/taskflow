from datetime import datetime
from typing import Dict, List

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlmodel import select

from app.db.models import Workspace
from app.schemas.workspace import WorkspaceCreate, WorkspaceUpdate
from app.services import workflow_service
from app.services.service_errors import ServiceNotFoundError


def filter_archived_widgets(workspaces: List[Workspace]) -> List[Workspace]:
    for workspace in workspaces:
        workspace.widgets = [widget for widget in workspace.widgets if not widget.is_archived]
    return workspaces


async def get_workspace_or_raise(
    session: AsyncSession,
    workspace_id: str,
    *,
    include_widgets: bool = False,
) -> Workspace:
    if not include_widgets:
        workspace = await session.get(Workspace, workspace_id)
        if not workspace:
            raise ServiceNotFoundError("Workspace no encontrado")
        return workspace

    statement = (
        select(Workspace)
        .where(Workspace.id == workspace_id)
        .options(selectinload(Workspace.widgets))
    )
    result = await session.execute(statement)
    workspace = result.scalar_one_or_none()
    if not workspace:
        raise ServiceNotFoundError("Workspace no encontrado")
    filter_archived_widgets([workspace])
    return workspace


async def list_workspaces(session: AsyncSession) -> List[Workspace]:
    statement = (
        select(Workspace)
        .options(selectinload(Workspace.widgets))
        .order_by(Workspace.is_pinned.desc(), Workspace.created_at)
    )
    result = await session.execute(statement)
    return filter_archived_widgets(result.scalars().all())


async def create_workspace(session: AsyncSession, data: WorkspaceCreate) -> Workspace:
    workspace = Workspace(name=data.name, description=data.description)
    session.add(workspace)
    await workflow_service.ensure_simple_tasks_workflow(session, workspace.id)
    await session.commit()
    return await get_workspace_or_raise(session, workspace.id, include_widgets=True)


async def update_workspace(
    session: AsyncSession,
    workspace_id: str,
    data: WorkspaceUpdate,
) -> Workspace:
    workspace = await get_workspace_or_raise(session, workspace_id, include_widgets=False)
    if data.name is not None:
        workspace.name = data.name
    if data.is_pinned is not None:
        workspace.is_pinned = data.is_pinned
    workspace.updated_at = datetime.utcnow()
    session.add(workspace)
    await session.commit()
    return await get_workspace_or_raise(session, workspace_id, include_widgets=True)


async def delete_workspace(session: AsyncSession, workspace_id: str) -> Dict[str, str]:
    workspace = await get_workspace_or_raise(session, workspace_id, include_widgets=False)
    await session.delete(workspace)
    await session.commit()
    return {"status": "success", "message": f"Workspace {workspace_id} eliminado correctamente"}
