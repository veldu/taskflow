import asyncio
from typing import Dict, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker
from sqlmodel import select

from app.core.clock import utcnow
from app.db.database import engine
from app.db.models import AppSetting
from app.features.settings.schemas import (
    AICloudProvider,
    AIConnectionStatus,
    AICredentialsUpdate,
    AIExecutionMode,
    AISettingsResponse,
    AISettingsUpdate,
    AIStatusReason,
    AITestConnectionResponse,
)
from app.features.settings.secrets import ai_secret_service
from app.llm.errors import CloudModeNotReadyError
from app.llm.providers.openai_compatible import OpenAICompatibleProvider
from app.llm.types import LLMGenerationOptions, LLMMessage, LLMRequest

APP_SETTING_AI_EXECUTION_MODE = "ai.execution_mode"
APP_SETTING_AI_CLOUD_PROVIDER = "ai.cloud_provider"
APP_SETTING_AI_CLOUD_BASE_URL = "ai.cloud_base_url"
APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL = "ai.cloud_spotlight_model"
APP_SETTING_AI_CLOUD_CREATE_MODEL = "ai.cloud_create_model"
APP_SETTING_AI_VALIDATION_STATUS = "ai.validation_status"
APP_SETTING_AI_VALIDATION_REASON = "ai.validation_reason"

AI_VALIDATION_STATUS_INVALID = "invalid"
AI_VALIDATION_STATUS_READY = "ready"

DEFAULT_CLOUD_BASE_URL = "https://api.openai.com/v1"


class ResolvedAIRuntimeSettings(AISettingsResponse):
    api_key: Optional[str] = None


def _normalize_optional_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None

    clean_value = value.strip()
    return clean_value or None


def _is_cloud_config_complete(settings: AISettingsResponse) -> bool:
    return bool(
        settings.cloud_provider
        and settings.cloud_base_url
        and settings.cloud_spotlight_model
        and settings.cloud_create_model
    )


async def _get_setting_map(session: AsyncSession) -> Dict[str, Optional[str]]:
    result = await session.execute(select(AppSetting))
    settings = list(result.scalars().all())
    return {setting.key: setting.value for setting in settings}


async def _set_setting(session: AsyncSession, key: str, value: Optional[str]) -> None:
    existing = await session.get(AppSetting, key)
    if existing is None:
        session.add(
            AppSetting(
                key=key,
                value=value,
                updated_at=utcnow(),
            )
        )
        return

    existing.value = value
    existing.updated_at = utcnow()
    session.add(existing)


async def _clear_validation_state(session: AsyncSession) -> None:
    await _set_setting(session, APP_SETTING_AI_VALIDATION_STATUS, None)
    await _set_setting(session, APP_SETTING_AI_VALIDATION_REASON, None)


def _build_settings_response(setting_map: Dict[str, Optional[str]]) -> AISettingsResponse:
    execution_mode_raw = setting_map.get(APP_SETTING_AI_EXECUTION_MODE) or AIExecutionMode.LOCAL.value
    provider_raw = setting_map.get(APP_SETTING_AI_CLOUD_PROVIDER)
    validation_status = setting_map.get(APP_SETTING_AI_VALIDATION_STATUS)
    execution_mode = AIExecutionMode(execution_mode_raw)

    cloud_provider = (
        AICloudProvider(provider_raw)
        if provider_raw in {provider.value for provider in AICloudProvider}
        else None
    )
    has_api_key = bool(
        execution_mode == AIExecutionMode.CLOUD
        and cloud_provider
        and ai_secret_service.has_api_key(cloud_provider)
    )

    response = AISettingsResponse(
        execution_mode=execution_mode,
        cloud_provider=cloud_provider,
        cloud_base_url=_normalize_optional_text(setting_map.get(APP_SETTING_AI_CLOUD_BASE_URL)),
        cloud_spotlight_model=_normalize_optional_text(setting_map.get(APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL)),
        cloud_create_model=_normalize_optional_text(setting_map.get(APP_SETTING_AI_CLOUD_CREATE_MODEL)),
        has_api_key=has_api_key,
        connection_status=AIConnectionStatus.READY,
        status_reason=None,
    )

    if response.execution_mode == AIExecutionMode.LOCAL:
        return response

    if not _is_cloud_config_complete(response):
        response.connection_status = AIConnectionStatus.INCOMPLETE
        response.status_reason = AIStatusReason.MISSING_CLOUD_CONFIG
        return response

    if not response.has_api_key:
        response.connection_status = AIConnectionStatus.INCOMPLETE
        response.status_reason = AIStatusReason.MISSING_API_KEY
        return response

    if validation_status == AI_VALIDATION_STATUS_INVALID:
        response.connection_status = AIConnectionStatus.INVALID
        response.status_reason = AIStatusReason.PROVIDER_VALIDATION_FAILED
        return response

    response.connection_status = AIConnectionStatus.READY
    response.status_reason = None
    return response


def _to_runtime_settings(settings: AISettingsResponse) -> ResolvedAIRuntimeSettings:
    api_key = None
    if settings.execution_mode == AIExecutionMode.CLOUD and settings.cloud_provider is not None:
        api_key = ai_secret_service.get_api_key(settings.cloud_provider)

    return ResolvedAIRuntimeSettings(
        **settings.model_dump(),
        api_key=api_key,
    )


def _assert_cloud_ready(settings: AISettingsResponse) -> None:
    if settings.execution_mode != AIExecutionMode.CLOUD:
        return

    if settings.connection_status == AIConnectionStatus.READY:
        return

    reason = settings.status_reason or AIStatusReason.MISSING_CLOUD_CONFIG
    raise CloudModeNotReadyError(reason=reason.value)


async def get_ai_settings(session: AsyncSession) -> AISettingsResponse:
    setting_map = await _get_setting_map(session)
    # El llavero del sistema puede bloquear (p. ej. mientras pide permiso al usuario).
    return await asyncio.to_thread(_build_settings_response, setting_map)


async def get_runtime_ai_settings() -> ResolvedAIRuntimeSettings:
    async_session = sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    async with async_session() as session:
        settings = await get_ai_settings(session)

    _assert_cloud_ready(settings)
    return await asyncio.to_thread(_to_runtime_settings, settings)


async def update_ai_settings(session: AsyncSession, payload: AISettingsUpdate) -> AISettingsResponse:
    previous_settings = await get_ai_settings(session)

    cloud_provider = payload.cloud_provider
    cloud_base_url = _normalize_optional_text(payload.cloud_base_url)
    cloud_spotlight_model = _normalize_optional_text(payload.cloud_spotlight_model)
    cloud_create_model = _normalize_optional_text(payload.cloud_create_model)

    if payload.execution_mode == AIExecutionMode.LOCAL:
        cloud_provider = cloud_provider or previous_settings.cloud_provider or AICloudProvider.OPENAI_COMPATIBLE

    await _set_setting(session, APP_SETTING_AI_EXECUTION_MODE, payload.execution_mode.value)
    await _set_setting(
        session,
        APP_SETTING_AI_CLOUD_PROVIDER,
        cloud_provider.value if cloud_provider is not None else None,
    )
    await _set_setting(session, APP_SETTING_AI_CLOUD_BASE_URL, cloud_base_url)
    await _set_setting(session, APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL, cloud_spotlight_model)
    await _set_setting(session, APP_SETTING_AI_CLOUD_CREATE_MODEL, cloud_create_model)

    cloud_config_changed = any(
        [
            previous_settings.cloud_provider != cloud_provider,
            previous_settings.cloud_base_url != cloud_base_url,
            previous_settings.cloud_spotlight_model != cloud_spotlight_model,
            previous_settings.cloud_create_model != cloud_create_model,
            previous_settings.execution_mode != payload.execution_mode,
        ]
    )

    if cloud_config_changed:
        await _clear_validation_state(session)

    await session.commit()
    return await get_ai_settings(session)


async def save_ai_credentials(
    session: AsyncSession,
    payload: AICredentialsUpdate,
) -> AISettingsResponse:
    settings = await get_ai_settings(session)
    provider = settings.cloud_provider or AICloudProvider.OPENAI_COMPATIBLE
    await asyncio.to_thread(ai_secret_service.save_api_key, provider, payload.api_key)
    await _clear_validation_state(session)
    await session.commit()
    return await get_ai_settings(session)


async def delete_ai_credentials(session: AsyncSession) -> AISettingsResponse:
    settings = await get_ai_settings(session)
    provider = settings.cloud_provider or AICloudProvider.OPENAI_COMPATIBLE
    await asyncio.to_thread(ai_secret_service.delete_api_key, provider)
    await _clear_validation_state(session)
    await session.commit()
    return await get_ai_settings(session)


async def test_ai_connection(session: AsyncSession) -> AITestConnectionResponse:
    settings = await get_ai_settings(session)

    if settings.execution_mode != AIExecutionMode.CLOUD:
        return AITestConnectionResponse(
            status="success",
            message="Local mode is ready and does not require cloud validation.",
            settings=settings,
        )

    try:
        _assert_cloud_ready(settings)
    except CloudModeNotReadyError:
        return AITestConnectionResponse(
            status="error",
            message="Cloud mode needs a valid API key and full model configuration before testing.",
            settings=settings,
        )

    runtime = _to_runtime_settings(settings)
    provider = OpenAICompatibleProvider(
        base_url=runtime.cloud_base_url or DEFAULT_CLOUD_BASE_URL,
        api_key=runtime.api_key or "",
    )

    try:
        await provider.generate(
            LLMRequest(
                messages=[
                    LLMMessage(role="system", content="Reply with OK."),
                    LLMMessage(role="user", content="ping"),
                ],
                model_name=runtime.cloud_spotlight_model or "",
                options=LLMGenerationOptions(max_tokens=16, temperature=0),
            )
        )
    except Exception:
        await _set_setting(session, APP_SETTING_AI_VALIDATION_STATUS, AI_VALIDATION_STATUS_INVALID)
        await _set_setting(
            session,
            APP_SETTING_AI_VALIDATION_REASON,
            AIStatusReason.PROVIDER_VALIDATION_FAILED.value,
        )
        await session.commit()
        return AITestConnectionResponse(
            status="error",
            message="Cloud validation failed. Check the API key, base URL and selected models.",
            settings=await get_ai_settings(session),
        )

    await _set_setting(session, APP_SETTING_AI_VALIDATION_STATUS, AI_VALIDATION_STATUS_READY)
    await _set_setting(session, APP_SETTING_AI_VALIDATION_REASON, None)
    await session.commit()
    return AITestConnectionResponse(
        status="success",
        message="Cloud connection validated successfully.",
        settings=await get_ai_settings(session),
    )
