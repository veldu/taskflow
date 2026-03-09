from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlmodel import select

from app.db.database import get_session
from app.db.models import Workspace
from app.schemas.workspace import WorkspaceCreate

router = APIRouter()

@router.get("/")
async def get_all_workspaces(session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Workspace).order_by(Workspace.created_at))
    return result.scalars().all()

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