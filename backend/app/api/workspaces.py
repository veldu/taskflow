from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlmodel import select

from app.db.database import get_session
from app.db.models import Workspace
from app.schemas.workspace import WorkspaceCreate, WorkspaceRead, WorkspaceUpdate

router = APIRouter()

def _filter_archived(workspaces):
    """Filtra widgets archivados de cada workspace cargado en memoria."""
    for ws in workspaces:
        ws.widgets = [w for w in ws.widgets if not w.is_archived]
    return workspaces

@router.get("/", response_model=List[WorkspaceRead])
async def get_all_workspaces(session: AsyncSession = Depends(get_session)):
    """Obtiene la lista de todos los workspaces con sus widgets."""
    statement = (
        select(Workspace)
        .options(selectinload(Workspace.widgets))
        .order_by(Workspace.is_pinned.desc(), Workspace.created_at)
    )
    result = await session.execute(statement)
    return _filter_archived(result.scalars().all())

@router.patch("/{workspace_id}", response_model=WorkspaceRead)
async def update_workspace(
    workspace_id: str, 
    data: WorkspaceUpdate, 
    session: AsyncSession = Depends(get_session)
):
    """Actualiza propiedades básicas del workspace (como el nombre o si está pineado)"""

    # Cargamos el workspace (sin widgets) para hacer la actualización.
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

    # Re-cargamos el objeto ya con los widgets para que FastAPI no intente hacer lazy-loading
    # después de que la sesión ya haya terminado.
    statement = (
        select(Workspace)
        .where(Workspace.id == workspace_id)
        .options(selectinload(Workspace.widgets))
    )
    result = await session.execute(statement)
    workspace_with_widgets = result.scalar_one_or_none()

    if not workspace_with_widgets:
        raise HTTPException(status_code=404, detail="Workspace no encontrado")

    _filter_archived([workspace_with_widgets])
    return workspace_with_widgets

@router.post("/", response_model=WorkspaceRead)
async def create_workspace(data: WorkspaceCreate, session: AsyncSession = Depends(get_session)):
    new_workspace = Workspace(name=data.name, description=data.description)
    session.add(new_workspace)
    await session.commit()

    # Para evitar lazy-loading fuera del contexto de la sesión, cargamos los widgets
    # explícitamente antes de devolver el objeto.
    statement = (
        select(Workspace)
        .where(Workspace.id == new_workspace.id)
        .options(selectinload(Workspace.widgets))
    )
    result = await session.execute(statement)
    workspace_with_widgets = result.scalar_one_or_none()

    if not workspace_with_widgets:
        raise HTTPException(status_code=500, detail="No se pudo cargar el workspace creado")

    return workspace_with_widgets

@router.get("/{workspace_id}", response_model=WorkspaceRead)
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

    _filter_archived([workspace])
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