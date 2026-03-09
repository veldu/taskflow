from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlmodel import select
from datetime import datetime

from app.db.database import get_session
from app.db.models import Workspace
from app.schemas.workspace import WorkspaceCreate
from app.schemas.workspace import WorkspaceUpdate

router = APIRouter()

@router.get("/")
async def get_all_workspaces(session: AsyncSession = Depends(get_session)):
    """Obtiene la lista de todos los workspaces. Los pineados salen primero."""
    # order_by acepta múltiples parámetros: primero los pineados (descendente para que True vaya antes que False), luego por fecha
    statement = select(Workspace).order_by(Workspace.is_pinned.desc(), Workspace.created_at)
    result = await session.execute(statement)
    return result.scalars().all()

@router.patch("/{workspace_id}")
async def update_workspace(
    workspace_id: str, 
    data: WorkspaceUpdate, 
    session: AsyncSession = Depends(get_session)
):
    """Actualiza propiedades básicas del workspace (como el nombre o si está pineado)"""
    workspace = await session.get(Workspace, workspace_id)
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace no encontrado")
    
    # Solo actualizamos lo que nos envíen en el JSON
    if data.name is not None:
        workspace.name = data.name
    if data.is_pinned is not None:
        workspace.is_pinned = data.is_pinned
        
    workspace.updated_at = datetime.utcnow()
    
    session.add(workspace)
    await session.commit()
    await session.refresh(workspace)
    
    return workspace

@router.post("/")
async def create_workspace(data: WorkspaceCreate, session: AsyncSession = Depends(get_session)):
    new_workspace = Workspace(name=data.name, description=data.description)
    session.add(new_workspace)
    await session.commit()
    await session.refresh(new_workspace)
    return {**new_workspace.dict(), "widgets": []}

@router.get("/{workspace_id}")
async def get_workspace(workspace_id: str, session: AsyncSession = Depends(get_session)):
    """Obtiene un workspace específico con todos sus widgets (El que ya teníamos)"""
    statement = (
        select(Workspace)
        .where(Workspace.id == workspace_id)
        .options(selectinload(Workspace.widgets))
    )
    result = await session.execute(statement)
    workspace = result.scalar_one_or_none()
    
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace no encontrado")
        
    return workspace

@router.delete("/{workspace_id}")
async def delete_workspace(
    workspace_id: str, 
    session: AsyncSession = Depends(get_session)
):
    """
    Borra un workspace de forma asíncrona usando el ORM.
    """
    workspace = await session.get(Workspace, workspace_id)
    
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace no encontrado")
    
    await session.delete(workspace)
    await session.commit()
    
    return {"status": "success", "message": f"Workspace {workspace_id} eliminado correctamente"}