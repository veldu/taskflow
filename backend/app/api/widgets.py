# Ruta: /backend/app/api/widgets.py

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession 

from app.db.database import get_session
from app.db.models import Widget
from app.schemas.widget import WidgetLayoutUpdate
from app.schemas.widget import WidgetUpdateConfig
from app.schemas.widget import WidgetCreate
from app.services.widget_lifecycle import archive_widget as archive_widget_record

router = APIRouter()

@router.post("/")
async def create_widget(
    widget_in: WidgetCreate, 
    session: AsyncSession = Depends(get_session) # O AsyncSession si estás usando asíncrono
):
    """
    Crea un nuevo widget asociado a un workspace.
    """
    # Verificamos que el workspace existe (opcional pero recomendado)
    # workspace = await session.get(Workspace, widget_in.workspace_id)
    # if not workspace:
    #     raise HTTPException(status_code=404, detail="Workspace no encontrado")
        
    new_widget = Widget(
        name=widget_in.name,
        type=widget_in.type,
        workspace_id=widget_in.workspace_id,
        config=widget_in.config,
        layout=widget_in.layout
    )
    
    session.add(new_widget)
    
    # Si usas base de datos asíncrona (await):
    await session.commit()
    await session.refresh(new_widget)
    
    # Si usas base de datos síncrona, quita los await:
    # session.commit()
    # session.refresh(new_widget)
    
    return new_widget

@router.patch("/{widget_id}/layout")
async def update_widget_layout(
    widget_id: str, 
    data: WidgetLayoutUpdate, 
    session: AsyncSession = Depends(get_session)
):
    widget = await session.get(Widget, widget_id)
    if not widget:
        raise HTTPException(status_code=404, detail="Widget no encontrado")
    
    # Hacemos una copia para que SQLAlchemy detecte el cambio en la columna JSON.
    current_layout = widget.layout or {}
    widget.layout = {**current_layout, **data.layout}
    
    session.add(widget)
    await session.commit()
    
    return {"status": "success", "widget_id": widget.id, "new_layout": widget.layout}

@router.patch("/{widget_id}/config")
async def update_widget_config(
    widget_id: str, 
    data: WidgetUpdateConfig, 
    session: AsyncSession = Depends(get_session)
):
    widget = await session.get(Widget, widget_id)
    if not widget:
        raise HTTPException(status_code=404, detail="Widget no encontrado")
    
    # Actualizamos el campo JSON de configuración
    widget.config = data.config
    session.add(widget)
    await session.commit()
    await session.refresh(widget)
    return widget

@router.patch("/{widget_id}/restore")
async def restore_widget(
    widget_id: str,
    session: AsyncSession = Depends(get_session)
):
    """Restaura un widget archivado (Soft Delete → Undo)."""
    widget = await session.get(Widget, widget_id)
    if not widget:
        raise HTTPException(status_code=404, detail="Widget no encontrado")
    
    widget.is_archived = False
    session.add(widget)
    await session.commit()
    await session.refresh(widget)
    
    return {
        "status": "success",
        "widget": {
            "id": widget.id,
            "type": widget.type,
            "name": widget.name,
            "config": widget.config,
            "layout": widget.layout,
            "workspace_id": widget.workspace_id
        }
    }

@router.patch("/{widget_id}/archive")
async def archive_widget(
    widget_id: str,
    session: AsyncSession = Depends(get_session)
):
    """Archiva un widget (Soft Delete)."""
    widget = await session.get(Widget, widget_id)
    if not widget:
        raise HTTPException(status_code=404, detail="Widget no encontrado")

    widget = await archive_widget_record(widget, session)

    return {
        "status": "success",
        "widget_id": widget.id,
        "archived": True,
    }
