# Ruta: /backend/app/api/widgets.py

from fastapi import APIRouter, Depends, HTTPException
# CORRECCIÓN AQUÍ: sqlalchemy (sin la 'l' extra) y desde ext.asyncio
from sqlalchemy.ext.asyncio import AsyncSession 

from app.db.database import get_session
from app.db.models import Widget
from app.schemas.widget import WidgetLayoutUpdate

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