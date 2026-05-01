from datetime import datetime
from typing import Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlmodel import select

from app.db.models import Page, PageDocumentState, Workspace
from app.schemas.page import PageCreate, PageUpdate
from app.services.service_errors import ServiceNotFoundError

DEFAULT_WHITEBOARD_PAGE_TITLE = "Whiteboard"
DEFAULT_DOCUMENT_CONTENT = {
    "type": "doc",
    "version": 1,
    "children": [],
}
DEFAULT_DOCUMENT_PRESENTATION = {
    "width": "normal",
    "showOutline": True,
    "showBacklinks": True,
}


def _utcnow() -> datetime:
    return datetime.utcnow()


def is_page_archived(page: Page) -> bool:
    return page.archived_at is not None


async def get_page_or_raise(session: AsyncSession, page_id: str) -> Page:
    statement = (
        select(Page)
        .where(Page.id == page_id)
        .options(selectinload(Page.document_state))
    )
    result = await session.execute(statement)
    page = result.scalar_one_or_none()
    if not page:
        raise ServiceNotFoundError("Page no encontrada")
    return page


async def list_workspace_pages(session: AsyncSession, workspace_id: str, *, include_archived: bool = False) -> List[Page]:
    statement = select(Page).where(Page.workspace_id == workspace_id).options(selectinload(Page.document_state))
    if not include_archived:
        statement = statement.where(Page.archived_at.is_(None))
    statement = statement.order_by(Page.position, Page.created_at)
    result = await session.execute(statement)
    return list(result.scalars().all())


async def get_default_whiteboard_page(session: AsyncSession, workspace_id: str) -> Optional[Page]:
    statement = (
        select(Page)
        .where(
            Page.workspace_id == workspace_id,
            Page.kind == "whiteboard",
            Page.archived_at.is_(None),
        )
        .order_by(Page.position, Page.created_at)
    )
    result = await session.execute(statement)
    return result.scalars().first()


async def create_default_whiteboard_page(session: AsyncSession, workspace_id: str) -> Page:
    existing = await get_default_whiteboard_page(session, workspace_id)
    if existing is not None:
        return existing

    page = Page(
        workspace_id=workspace_id,
        kind="whiteboard",
        title=DEFAULT_WHITEBOARD_PAGE_TITLE,
        position=0,
        created_at=_utcnow(),
        updated_at=_utcnow(),
    )
    session.add(page)
    await session.flush()
    return page


async def ensure_default_whiteboard_page(session: AsyncSession, workspace_id: str) -> Page:
    return await create_default_whiteboard_page(session, workspace_id)


async def initialize_document_state(session: AsyncSession, page_id: str) -> PageDocumentState:
    existing = await session.get(PageDocumentState, page_id)
    if existing is not None:
        return existing

    state = PageDocumentState(
        page_id=page_id,
        content=DEFAULT_DOCUMENT_CONTENT,
        presentation=DEFAULT_DOCUMENT_PRESENTATION,
        created_at=_utcnow(),
        updated_at=_utcnow(),
    )
    session.add(state)
    await session.flush()
    return state


async def create_page(session: AsyncSession, data: PageCreate) -> Page:
    workspace = await session.get(Workspace, data.workspace_id)
    if not workspace:
        raise ServiceNotFoundError("Workspace no encontrado")

    existing_pages = await list_workspace_pages(session, data.workspace_id, include_archived=True)
    next_position = max([page.position for page in existing_pages], default=-1) + 1
    page = Page(
        workspace_id=data.workspace_id,
        parent_page_id=data.parent_page_id,
        kind=data.kind,
        title=data.title,
        icon=data.icon,
        position=next_position,
        created_at=_utcnow(),
        updated_at=_utcnow(),
    )
    session.add(page)
    await session.flush()

    if page.kind == "document":
        await initialize_document_state(session, page.id)

    await session.commit()
    return await get_page_or_raise(session, page.id)


async def update_page(session: AsyncSession, page_id: str, data: PageUpdate) -> Page:
    page = await get_page_or_raise(session, page_id)
    if data.title is not None:
        page.title = data.title
    if data.icon is not None:
        page.icon = data.icon
    if data.parent_page_id is not None:
        page.parent_page_id = data.parent_page_id
    if data.position is not None:
        page.position = data.position
    if data.archived is not None:
        page.archived_at = _utcnow() if data.archived else None
    page.updated_at = _utcnow()
    session.add(page)
    await session.commit()
    return await get_page_or_raise(session, page.id)


async def reorder_pages(
    session: AsyncSession,
    workspace_id: str,
    items: List[Dict[str, Optional[str]]],
) -> List[Page]:
    pages = await list_workspace_pages(session, workspace_id, include_archived=True)
    pages_by_id = {page.id: page for page in pages}
    for item in items:
        page = pages_by_id.get(item["id"])
        if page is None:
            continue
        page.position = int(item["position"])
        page.parent_page_id = item.get("parent_page_id")
        page.updated_at = _utcnow()
        session.add(page)
    await session.commit()
    return await list_workspace_pages(session, workspace_id)
