# Ruta: /backend/app/api/widgets.py

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession 

from app.db.database import get_session
from app.db.models import Widget
from app.schemas.widget import WidgetLayoutUpdate
from app.schemas.widget import WidgetUpdateConfig

router = APIRouter()

@router.patch("/{widget_id}/layout")
async def update_widget_layout(
    widget_id: str, 
    data: WidgetLayoutUpdate, 
    session: AsyncSession = Depends(get_session)
):
    widget = await session.get(Widget, widget_id)
    if not widget:
        raise HTTPException(status_code=404, detail="Widget no encontrado")
    
    current_layout = widget.layout or {}
    current_layout.update(data.layout)
    widget.layout = current_layout
    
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