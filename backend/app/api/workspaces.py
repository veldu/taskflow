from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.workspace import WorkspaceCreate, WorkspaceRead, WorkspaceUpdate
from app.services import workspace_service, workspace_transfer_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()

@router.get("/", response_model=List[WorkspaceRead])
async def get_all_workspaces(session: AsyncSession = Depends(get_session)):
    return await workspace_service.list_workspaces(session)

@router.patch("/{workspace_id}", response_model=WorkspaceRead)
async def update_workspace(
    workspace_id: str, 
    data: WorkspaceUpdate, 
    session: AsyncSession = Depends(get_session)
):
    try:
        return await workspace_service.update_workspace(session, workspace_id, data)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.post("/", response_model=WorkspaceRead)
async def create_workspace(data: WorkspaceCreate, session: AsyncSession = Depends(get_session)):
    return await workspace_service.create_workspace(session, data)

@router.post("/import", response_model=WorkspaceRead)
async def import_workspace(data: Dict[str, Any], session: AsyncSession = Depends(get_session)):
    try:
        return await workspace_transfer_service.import_workspace(session, data)
    except workspace_transfer_service.WorkspaceImportError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/{workspace_id}/export")
async def export_workspace(workspace_id: str, session: AsyncSession = Depends(get_session)):
    try:
        return await workspace_transfer_service.export_workspace(session, workspace_id)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.get("/{workspace_id}", response_model=WorkspaceRead)
async def get_workspace(workspace_id: str, session: AsyncSession = Depends(get_session)):
    try:
        return await workspace_service.get_workspace_or_raise(session, workspace_id, include_widgets=True)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.delete("/{workspace_id}")
async def delete_workspace(
    workspace_id: str, 
    session: AsyncSession = Depends(get_session)
):
    try:
        return await workspace_service.delete_workspace(session, workspace_id)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
