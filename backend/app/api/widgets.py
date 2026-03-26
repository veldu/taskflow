# Ruta: /backend/app/api/widgets.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession 

from app.db.database import get_session
from app.schemas.widget import WidgetCreate
from app.schemas.widget import WidgetLayoutUpdate
from app.schemas.widget import WidgetRename
from app.schemas.widget import WidgetUpdateConfig
from app.services.kanban_service import KanbanDomainError
from app.services.service_errors import ServiceNotFoundError
from app.services import widget_service

router = APIRouter()

@router.post("/")
async def create_widget(
    widget_in: WidgetCreate, 
    session: AsyncSession = Depends(get_session)
):
    try:
        return await widget_service.create_widget(session, widget_in)
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.patch("/{widget_id}/layout")
async def update_widget_layout(
    widget_id: str, 
    data: WidgetLayoutUpdate, 
    session: AsyncSession = Depends(get_session)
):
    try:
        return await widget_service.update_widget_layout(session, widget_id, data.layout)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.patch("/{widget_id}/config")
async def update_widget_config(
    widget_id: str, 
    data: WidgetUpdateConfig, 
    session: AsyncSession = Depends(get_session)
):
    try:
        return await widget_service.update_widget_config(session, widget_id, data.config)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except KanbanDomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/{widget_id}")
async def rename_widget(
    widget_id: str,
    data: WidgetRename,
    session: AsyncSession = Depends(get_session)
):
    try:
        return await widget_service.update_widget_name(session, widget_id, data.name)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.patch("/{widget_id}/restore")
async def restore_widget(
    widget_id: str,
    session: AsyncSession = Depends(get_session)
):
    try:
        return await widget_service.restore_widget(session, widget_id)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

@router.patch("/{widget_id}/archive")
async def archive_widget(
    widget_id: str,
    session: AsyncSession = Depends(get_session)
):
    try:
        return await widget_service.archive_widget(session, widget_id)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
