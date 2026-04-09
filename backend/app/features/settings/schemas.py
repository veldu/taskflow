from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class AIExecutionMode(str, Enum):
    LOCAL = "local"
    CLOUD = "cloud"


class AICloudProvider(str, Enum):
    OPENAI_COMPATIBLE = "openai_compatible"


class AIConnectionStatus(str, Enum):
    READY = "ready"
    INCOMPLETE = "incomplete"
    INVALID = "invalid"


class AIStatusReason(str, Enum):
    MISSING_API_KEY = "missing_api_key"
    MISSING_CLOUD_CONFIG = "missing_cloud_config"
    PROVIDER_VALIDATION_FAILED = "provider_validation_failed"


class AISettingsResponse(BaseModel):
    execution_mode: AIExecutionMode = AIExecutionMode.LOCAL
    cloud_provider: Optional[AICloudProvider] = None
    cloud_base_url: Optional[str] = None
    cloud_spotlight_model: Optional[str] = None
    cloud_create_model: Optional[str] = None
    has_api_key: bool = False
    connection_status: AIConnectionStatus = AIConnectionStatus.READY
    status_reason: Optional[AIStatusReason] = None


class AISettingsUpdate(BaseModel):
    execution_mode: AIExecutionMode = AIExecutionMode.LOCAL
    cloud_provider: Optional[AICloudProvider] = None
    cloud_base_url: Optional[str] = None
    cloud_spotlight_model: Optional[str] = None
    cloud_create_model: Optional[str] = None


class AICredentialsUpdate(BaseModel):
    api_key: str = Field(min_length=1)


class AITestConnectionResponse(BaseModel):
    status: str
    message: str
    settings: AISettingsResponse
