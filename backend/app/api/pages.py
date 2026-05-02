from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.page import PageCreate, PageRead, PageReorderRequest, PageUpdate
from app.services import page_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()


@router.post("/", response_model=PageRead)
async def create_page(data: PageCreate, session: AsyncSession = Depends(get_session)):
    try:
        return await page_service.create_page(session, data)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/{page_id}", response_model=PageRead)
async def update_page(page_id: str, data: PageUpdate, session: AsyncSession = Depends(get_session)):
    try:
        return await page_service.update_page(session, page_id, data)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/reorder/{workspace_id}", response_model=List[PageRead])
async def reorder_pages(workspace_id: str, data: PageReorderRequest, session: AsyncSession = Depends(get_session)):
    return await page_service.reorder_pages(
        session,
        workspace_id,
        [
            {
                "id": item.id,
                "position": item.position,
                "parent_page_id": item.parent_page_id,
            }
            for item in data.items
        ],
    )
