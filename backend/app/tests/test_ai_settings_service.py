from datetime import datetime

import pytest

from app.db.models import AppSetting
from app.features.settings.schemas import (
    AICloudProvider,
    AIConnectionStatus,
    AICredentialsUpdate,
    AIExecutionMode,
    AISettingsUpdate,
    AIStatusReason,
)
from app.features.settings import service as settings_service


class _FakeExecuteResult:
    def __init__(self, items):
        self._items = items

    class _Scalars:
        def __init__(self, items):
            self._items = items

        def all(self):
            return self._items

    def scalars(self):
        return self._Scalars(self._items)


class _FakeSession:
    def __init__(self, settings=None):
        self.settings = settings or {}
        self.commits = 0

    async def execute(self, statement):
        return _FakeExecuteResult(list(self.settings.values()))

    async def get(self, model, entity_id):
        return self.settings.get(entity_id)

    def add(self, instance):
        self.settings[instance.key] = instance

    async def commit(self):
        self.commits += 1


@pytest.mark.asyncio
async def test_update_ai_settings_persists_cloud_mode_and_models(monkeypatch):
    session = _FakeSession()
    monkeypatch.setattr(settings_service.ai_secret_service, "has_api_key", lambda provider: False)

    response = await settings_service.update_ai_settings(
        session,
        AISettingsUpdate(
          execution_mode=AIExecutionMode.CLOUD,
          cloud_provider=AICloudProvider.OPENAI_COMPATIBLE,
          cloud_base_url="https://api.openai.com/v1",
          cloud_spotlight_model="gpt-4.1-mini",
          cloud_create_model="gpt-4.1",
        ),
    )

    assert session.settings[settings_service.APP_SETTING_AI_EXECUTION_MODE].value == "cloud"
    assert session.settings[settings_service.APP_SETTING_AI_CLOUD_BASE_URL].value == "https://api.openai.com/v1"
    assert response.execution_mode == AIExecutionMode.CLOUD
    assert response.connection_status == AIConnectionStatus.INCOMPLETE
    assert response.status_reason == AIStatusReason.MISSING_API_KEY


@pytest.mark.asyncio
async def test_delete_ai_credentials_keeps_cloud_mode_and_marks_incomplete(monkeypatch):
    session = _FakeSession(
        settings={
            settings_service.APP_SETTING_AI_EXECUTION_MODE: AppSetting(
                key=settings_service.APP_SETTING_AI_EXECUTION_MODE,
                value="cloud",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_PROVIDER: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_PROVIDER,
                value="openai_compatible",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_BASE_URL: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_BASE_URL,
                value="https://api.openai.com/v1",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL,
                value="gpt-4.1-mini",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_CREATE_MODEL: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_CREATE_MODEL,
                value="gpt-4.1",
                updated_at=datetime.utcnow(),
            ),
        }
    )

    deleted = []

    monkeypatch.setattr(settings_service.ai_secret_service, "delete_api_key", lambda provider: deleted.append(provider.value))
    monkeypatch.setattr(settings_service.ai_secret_service, "has_api_key", lambda provider: False)

    response = await settings_service.delete_ai_credentials(session)

    assert deleted == ["openai_compatible"]
    assert response.execution_mode == AIExecutionMode.CLOUD
    assert response.connection_status == AIConnectionStatus.INCOMPLETE
    assert response.status_reason == AIStatusReason.MISSING_API_KEY


@pytest.mark.asyncio
async def test_save_ai_credentials_marks_cloud_ready_when_config_is_complete(monkeypatch):
    session = _FakeSession(
        settings={
            settings_service.APP_SETTING_AI_EXECUTION_MODE: AppSetting(
                key=settings_service.APP_SETTING_AI_EXECUTION_MODE,
                value="cloud",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_PROVIDER: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_PROVIDER,
                value="openai_compatible",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_BASE_URL: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_BASE_URL,
                value="https://api.openai.com/v1",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_SPOTLIGHT_MODEL,
                value="gpt-4.1-mini",
                updated_at=datetime.utcnow(),
            ),
            settings_service.APP_SETTING_AI_CLOUD_CREATE_MODEL: AppSetting(
                key=settings_service.APP_SETTING_AI_CLOUD_CREATE_MODEL,
                value="gpt-4.1",
                updated_at=datetime.utcnow(),
            ),
        }
    )

    saved = []

    monkeypatch.setattr(settings_service.ai_secret_service, "save_api_key", lambda provider, api_key: saved.append((provider.value, api_key)))
    monkeypatch.setattr(settings_service.ai_secret_service, "has_api_key", lambda provider: True)

    response = await settings_service.save_ai_credentials(
        session,
        AICredentialsUpdate(api_key="secret"),
    )

    assert saved == [("openai_compatible", "secret")]
    assert response.execution_mode == AIExecutionMode.CLOUD
    assert response.connection_status == AIConnectionStatus.READY
