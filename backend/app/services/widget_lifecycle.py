from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Widget


async def archive_widget(widget: Widget, session: AsyncSession) -> Widget:
    """Aplica el soft delete estándar de un widget y lo persiste."""
    widget.is_archived = True
    widget.updated_at = datetime.utcnow()
    session.add(widget)
    await session.commit()
    await session.refresh(widget)
    return widget
