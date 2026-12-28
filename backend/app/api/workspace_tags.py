from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.workspace_tag import (
    WorkspaceTagCreate,
    WorkspaceTagListResponse,
    WorkspaceTagRead,
)
from app.services import workspace_tag_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()


@router.get("/workspaces/{workspace_id}/tags", response_model=WorkspaceTagListResponse)
async def list_workspace_tags(
    workspace_id: str,
    session: AsyncSession = Depends(get_session),
):
    tags = await workspace_tag_service.list_workspace_tags(session, workspace_id)
    return WorkspaceTagListResponse(tags=[WorkspaceTagRead.model_validate(t) for t in tags])


@router.post("/workspaces/{workspace_id}/tags", response_model=WorkspaceTagRead)
async def create_workspace_tag(
    workspace_id: str,
    data: WorkspaceTagCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        tag = await workspace_tag_service.create_workspace_tag(
            session,
            workspace_id,
            tag_id=data.id,
            label=data.label,
            color=data.color,
        )
        return WorkspaceTagRead.model_validate(tag)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/workspaces/{workspace_id}/tags/{tag_id}")
async def delete_workspace_tag(
    workspace_id: str,
    tag_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await workspace_tag_service.delete_workspace_tag(session, tag_id)
        return {"status": "success", "tag_id": tag_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
