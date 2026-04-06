from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.workspace_creation import (
    WorkspaceCreationBuildResponse,
    WorkspaceCreationBuildRequest,
    WorkspaceCreationContextPatchRequest,
    WorkspaceCreationMessageRequest,
    WorkspaceCreationSessionEnvelope,
)
from app.services import workspace_creation_service

router = APIRouter()


@router.post("/sessions", response_model=WorkspaceCreationSessionEnvelope)
async def create_or_get_workspace_creation_session(
    session: AsyncSession = Depends(get_session),
):
    return await workspace_creation_service.get_or_create_active_session(session)


@router.post("/sessions/{session_id}/messages", response_model=WorkspaceCreationSessionEnvelope)
async def post_workspace_creation_message(
    session_id: str,
    request: WorkspaceCreationMessageRequest,
    session: AsyncSession = Depends(get_session),
):
    return await workspace_creation_service.process_user_message(
        session,
        session_id,
        request.content,
    )


@router.patch("/sessions/{session_id}/context", response_model=WorkspaceCreationSessionEnvelope)
async def patch_workspace_creation_context(
    session_id: str,
    request: WorkspaceCreationContextPatchRequest,
    session: AsyncSession = Depends(get_session),
):
    return await workspace_creation_service.patch_session_context(
        session,
        session_id,
        action=request.action,
        chip_id=request.chip_id,
        value=request.value,
    )


@router.post("/sessions/{session_id}/build", response_model=WorkspaceCreationBuildResponse)
async def build_workspace_from_creation_session(
    session_id: str,
    request: Optional[WorkspaceCreationBuildRequest] = None,
    session: AsyncSession = Depends(get_session),
):
    return await workspace_creation_service.build_session_workspace(
        session,
        session_id,
        confirmation_message=request.confirmation_message if request else None,
    )


@router.delete("/sessions/{session_id}", response_model=WorkspaceCreationSessionEnvelope)
async def discard_workspace_creation_session(
    session_id: str,
    session: AsyncSession = Depends(get_session),
):
    return await workspace_creation_service.discard_session(session, session_id)
