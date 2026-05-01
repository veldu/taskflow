from datetime import datetime
from typing import Dict, List

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy import delete as sa_delete
from sqlmodel import select

from app.db.models import (
    ChatHistory,
    Event,
    Initiative,
    KanbanTask,
    Page,
    PageDocumentState,
    Task,
    TaskScheduleBlock,
    TaskTimeEntry,
    TaskType,
    Widget,
    Workflow,
    WorkflowState,
    WorkflowTransition,
    Workspace,
    WorkspaceCreationSession,
)
from app.schemas.workspace import WorkspaceCreate, WorkspaceUpdate
from app.services import page_service, workflow_service
from app.services.service_errors import ServiceNotFoundError


def filter_archived_widgets(workspaces: List[Workspace]) -> List[Workspace]:
    for workspace in workspaces:
        workspace.widgets = [widget for widget in workspace.widgets if not widget.is_archived]
        workspace.pages = [page for page in workspace.pages if not page_service.is_page_archived(page)]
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
        .options(
            selectinload(Workspace.widgets),
            selectinload(Workspace.pages).selectinload(Page.document_state),
        )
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
        .options(
            selectinload(Workspace.widgets),
            selectinload(Workspace.pages).selectinload(Page.document_state),
        )
        .order_by(Workspace.is_pinned.desc(), Workspace.created_at)
    )
    result = await session.execute(statement)
    return filter_archived_widgets(result.scalars().all())


async def create_workspace(session: AsyncSession, data: WorkspaceCreate) -> Workspace:
    workspace = Workspace(name=data.name, description=data.description)
    session.add(workspace)
    await session.flush()
    await page_service.create_default_whiteboard_page(session, workspace.id)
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

    workflow_result = await session.execute(
        select(Workflow.id).where(Workflow.workspace_id == workspace_id)
    )
    workflow_ids = list(workflow_result.scalars().all())

    await session.execute(
        sa_delete(TaskTimeEntry).where(TaskTimeEntry.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(TaskScheduleBlock).where(TaskScheduleBlock.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(Task).where(Task.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(KanbanTask).where(KanbanTask.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(Event).where(Event.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(Initiative).where(Initiative.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(TaskType).where(TaskType.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(ChatHistory).where(ChatHistory.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(PageDocumentState).where(
            PageDocumentState.page_id.in_(
                select(Page.id).where(Page.workspace_id == workspace_id)
            )
        )
    )
    await session.execute(
        sa_delete(Page).where(Page.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(Widget).where(Widget.workspace_id == workspace_id)
    )
    await session.execute(
        sa_delete(WorkspaceCreationSession).where(WorkspaceCreationSession.created_workspace_id == workspace_id)
    )

    if workflow_ids:
        await session.execute(
            sa_delete(WorkflowTransition).where(WorkflowTransition.workflow_id.in_(workflow_ids))
        )
        await session.execute(
            sa_delete(WorkflowState).where(WorkflowState.workflow_id.in_(workflow_ids))
        )
        await session.execute(
            sa_delete(Workflow).where(Workflow.id.in_(workflow_ids))
        )

    await session.delete(workspace)
    await session.commit()
    return {"status": "success", "message": f"Workspace {workspace_id} eliminado correctamente"}
