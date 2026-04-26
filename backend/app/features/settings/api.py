from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.features.settings.schemas import (
    AICredentialsUpdate,
    AISettingsResponse,
    AISettingsUpdate,
    AITestConnectionResponse,
)
from app.features.settings.service import (
    delete_ai_credentials,
    get_ai_settings,
    save_ai_credentials,
    test_ai_connection,
    update_ai_settings,
)

router = APIRouter()


@router.get("/ai", response_model=AISettingsResponse)
async def get_ai_settings_endpoint(
    session: AsyncSession = Depends(get_session),
):
    return await get_ai_settings(session)


@router.put("/ai", response_model=AISettingsResponse)
async def update_ai_settings_endpoint(
    payload: AISettingsUpdate,
    session: AsyncSession = Depends(get_session),
):
    return await update_ai_settings(session, payload)


@router.post("/ai/credentials", response_model=AISettingsResponse)
async def save_ai_credentials_endpoint(
    payload: AICredentialsUpdate,
    session: AsyncSession = Depends(get_session),
):
    return await save_ai_credentials(session, payload)


@router.delete("/ai/credentials", response_model=AISettingsResponse)
async def delete_ai_credentials_endpoint(
    session: AsyncSession = Depends(get_session),
):
    return await delete_ai_credentials(session)


@router.post("/ai/test", response_model=AITestConnectionResponse)
async def test_ai_connection_endpoint(
    session: AsyncSession = Depends(get_session),
):
    return await test_ai_connection(session)
