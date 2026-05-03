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
    "content": [
        {
            "type": "paragraph",
        }
    ],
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


def normalize_document_content(content: Optional[Dict[str, object]]) -> Dict[str, object]:
    if not isinstance(content, dict):
        return dict(DEFAULT_DOCUMENT_CONTENT)

    legacy_children = content.get("children")
    normalized_content = content.get("content")

    if isinstance(normalized_content, list):
        next_content = normalized_content
    elif isinstance(legacy_children, list):
        next_content = legacy_children
    else:
        next_content = []

    if not next_content:
        next_content = [{"type": "paragraph"}]

    return {
        "type": "doc",
        "version": 1,
        "content": next_content,
    }


def normalize_document_presentation(presentation: Optional[Dict[str, object]]) -> Dict[str, object]:
    if not isinstance(presentation, dict):
        return dict(DEFAULT_DOCUMENT_PRESENTATION)

    return {
        **DEFAULT_DOCUMENT_PRESENTATION,
        **presentation,
    }


async def touch_page_document_state(session: AsyncSession, page_id: str) -> Optional[PageDocumentState]:
    state = await session.get(PageDocumentState, page_id)
    if state is None:
        return None

    state.content = normalize_document_content(state.content)
    state.presentation = normalize_document_presentation(state.presentation)
    state.updated_at = _utcnow()
    session.add(state)
    await session.flush()
    return state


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

    if page.kind == "document" and page.document_state is not None:
        await touch_page_document_state(session, page.id)
    return page


async def get_parent_page_or_raise(
    session: AsyncSession,
    *,
    workspace_id: str,
    parent_page_id: Optional[str],
    child_kind: str,
    current_page_id: Optional[str] = None,
) -> Optional[Page]:
    if parent_page_id is None:
        return None

    if child_kind != "document":
        raise ValueError("Solo las páginas de tipo document pueden anidarse dentro de otras páginas.")

    parent_page = await get_page_or_raise(session, parent_page_id)
    if parent_page.workspace_id != workspace_id:
        raise ValueError("La página padre debe pertenecer al mismo workspace.")

    if is_page_archived(parent_page):
        raise ValueError("No se puede anidar una página dentro de una página archivada.")

    if parent_page.kind != "document":
        raise ValueError("Solo se pueden crear subdocumentos dentro de páginas document.")

    if current_page_id and parent_page.id == current_page_id:
        raise ValueError("Una página no puede ser padre de sí misma.")

    if current_page_id:
        pages = await list_workspace_pages(session, workspace_id, include_archived=True)
        children_by_parent_id = {}
        for existing_page in pages:
            if existing_page.parent_page_id is None:
                continue
            children = children_by_parent_id.get(existing_page.parent_page_id, [])
            children.append(existing_page.id)
            children_by_parent_id[existing_page.parent_page_id] = children

        stack = list(children_by_parent_id.get(current_page_id, []))
        descendants = set()
        while stack:
            next_page_id = stack.pop()
            if next_page_id in descendants:
                continue
            descendants.add(next_page_id)
            stack.extend(children_by_parent_id.get(next_page_id, []))

        if parent_page.id in descendants:
            raise ValueError("No se puede mover una página dentro de uno de sus descendientes.")

    return parent_page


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
        existing.content = normalize_document_content(existing.content)
        existing.presentation = normalize_document_presentation(existing.presentation)
        existing.updated_at = _utcnow()
        session.add(existing)
        await session.flush()
        return existing

    state = PageDocumentState(
        page_id=page_id,
        content=normalize_document_content(DEFAULT_DOCUMENT_CONTENT),
        presentation=normalize_document_presentation(DEFAULT_DOCUMENT_PRESENTATION),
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

    await get_parent_page_or_raise(
        session,
        workspace_id=data.workspace_id,
        parent_page_id=data.parent_page_id,
        child_kind=data.kind,
    )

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
    page_updated_at = _utcnow()
    if data.title is not None:
        page.title = data.title
    if data.icon is not None:
        page.icon = data.icon
    if "parent_page_id" in data.model_fields_set:
        await get_parent_page_or_raise(
            session,
            workspace_id=page.workspace_id,
            parent_page_id=data.parent_page_id,
            child_kind=page.kind,
            current_page_id=page.id,
        )
        page.parent_page_id = data.parent_page_id
    if data.position is not None:
        page.position = data.position
    if data.archived is not None:
        page.archived_at = page_updated_at if data.archived else None
        if data.archived:
            pages = await list_workspace_pages(session, page.workspace_id, include_archived=True)
            children_by_parent_id = {}
            for existing_page in pages:
                if existing_page.parent_page_id is None:
                    continue
                children = children_by_parent_id.get(existing_page.parent_page_id, [])
                children.append(existing_page)
                children_by_parent_id[existing_page.parent_page_id] = children

            stack = list(children_by_parent_id.get(page.id, []))
            while stack:
                child_page = stack.pop()
                child_page.archived_at = page.archived_at
                child_page.updated_at = page_updated_at
                session.add(child_page)
                stack.extend(children_by_parent_id.get(child_page.id, []))

    if data.document_content is not None or data.document_presentation is not None:
        document_state = await initialize_document_state(session, page.id)
        if data.document_content is not None:
            document_state.content = normalize_document_content(data.document_content)
        if data.document_presentation is not None:
            document_state.presentation = normalize_document_presentation(data.document_presentation)
        document_state.updated_at = _utcnow()
        session.add(document_state)

    page.updated_at = page_updated_at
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
    next_parent_by_id = {page.id: page.parent_page_id for page in pages}
    next_position_by_id = {page.id: page.position for page in pages}

    for item in items:
        page = pages_by_id.get(item["id"])
        if page is None:
            continue
        next_parent_by_id[page.id] = item.get("parent_page_id")
        next_position_by_id[page.id] = int(item["position"])

    for item in items:
        page = pages_by_id.get(item["id"])
        if page is None:
            continue

        next_parent_page_id = next_parent_by_id.get(page.id)
        if next_parent_page_id is not None:
            if page.kind != "document":
                raise ValueError("Solo las páginas document pueden anidarse dentro de otras páginas.")

            parent_page = pages_by_id.get(next_parent_page_id)
            if parent_page is None or parent_page.workspace_id != workspace_id:
                raise ValueError("La página padre debe pertenecer al mismo workspace.")
            if is_page_archived(parent_page):
                raise ValueError("No se puede anidar una página dentro de una página archivada.")
            if parent_page.kind != "document":
                raise ValueError("Solo se pueden crear subdocumentos dentro de páginas document.")

        visited = set([page.id])
        cursor = next_parent_page_id
        while cursor is not None:
            if cursor in visited:
                raise ValueError("No se puede mover una página dentro de sí misma o de uno de sus descendientes.")
            visited.add(cursor)
            cursor = next_parent_by_id.get(cursor)

    for item in items:
        page = pages_by_id.get(item["id"])
        if page is None:
            continue
        page.position = next_position_by_id[page.id]
        page.parent_page_id = next_parent_by_id[page.id]
        page.updated_at = _utcnow()
        session.add(page)
    await session.commit()
    return await list_workspace_pages(session, workspace_id)
