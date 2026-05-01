from datetime import datetime
from typing import Any, Dict

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Widget
from app.schemas.widget import WidgetCreate
from app.services.html_sanitizer import sanitize_rich_text_html
from app.services import page_service
from app.services.service_errors import ServiceNotFoundError
from app.services import kanban_service


def _utcnow() -> datetime:
    return datetime.utcnow()


def touch_widget(widget: Widget) -> Widget:
    widget.updated_at = _utcnow()
    return widget


def _sanitize_widget_config(widget_type: str, config: Dict[str, Any]) -> Dict[str, Any]:
    if widget_type != "notes" or not isinstance(config, dict):
        return config

    next_config = dict(config)
    if "content" in next_config:
        next_config["content"] = sanitize_rich_text_html(next_config.get("content"))
    return next_config


def _normalize_widget_layout(current_layout: Dict[str, Any], layout_patch: Dict[str, Any]) -> Dict[str, Any]:
    next_layout = {**current_layout, **layout_patch}
    if next_layout.get("minimized") is False:
        next_layout["minimizedAt"] = None
    return next_layout


async def create_widget(session: AsyncSession, widget_in: WidgetCreate) -> Widget:
    page_id = widget_in.page_id
    if not page_id:
        page = await page_service.ensure_default_whiteboard_page(session, widget_in.workspace_id)
        page_id = page.id

    widget = Widget(
        name=widget_in.name,
        type=widget_in.type,
        workspace_id=widget_in.workspace_id,
        page_id=page_id,
        config=_sanitize_widget_config(widget_in.type, widget_in.config or {}),
        layout=widget_in.layout,
    )
    session.add(widget)
    await session.commit()
    if widget.type == "kanban":
        await kanban_service.sync_board_workflow(session, widget, commit=True)
    await session.refresh(widget)
    return widget


async def get_widget_or_raise(session: AsyncSession, widget_id: str) -> Widget:
    widget = await session.get(Widget, widget_id)
    if not widget:
        raise ServiceNotFoundError("Widget no encontrado")
    return widget


async def update_widget_layout(
    session: AsyncSession,
    widget_id: str,
    layout_patch: Dict[str, Any],
) -> Dict[str, Any]:
    widget = await get_widget_or_raise(session, widget_id)
    current_layout = widget.layout or {}
    widget.layout = _normalize_widget_layout(current_layout, layout_patch)
    touch_widget(widget)
    session.add(widget)
    await session.commit()
    return {"status": "success", "widget_id": widget.id, "new_layout": widget.layout}


async def update_widget_config(
    session: AsyncSession,
    widget_id: str,
    config: Dict[str, Any],
) -> Widget:
    widget = await get_widget_or_raise(session, widget_id)
    widget.config = _sanitize_widget_config(widget.type, config)
    touch_widget(widget)
    session.add(widget)
    if widget.type == "kanban":
        await kanban_service.sync_board_workflow(session, widget)
    await session.commit()
    await session.refresh(widget)
    return widget


async def update_widget_name(
    session: AsyncSession,
    widget_id: str,
    name: str,
) -> Widget:
    widget = await get_widget_or_raise(session, widget_id)
    widget.name = name
    touch_widget(widget)
    session.add(widget)
    if widget.type == "kanban":
        await kanban_service.sync_board_workflow(session, widget)
    await session.commit()
    await session.refresh(widget)
    return widget


async def restore_widget(session: AsyncSession, widget_id: str) -> Dict[str, Any]:
    widget = await get_widget_or_raise(session, widget_id)
    widget.is_archived = False
    touch_widget(widget)
    session.add(widget)
    if widget.type == "kanban":
        await kanban_service.sync_board_workflow(session, widget)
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
            "workspace_id": widget.workspace_id,
            "page_id": widget.page_id,
        },
    }


async def archive_widget(session: AsyncSession, widget_id: str) -> Dict[str, Any]:
    widget = await get_widget_or_raise(session, widget_id)
    widget.is_archived = True
    touch_widget(widget)
    session.add(widget)
    await session.commit()
    await session.refresh(widget)
    return {
        "status": "success",
        "widget_id": widget.id,
        "archived": True,
    }
