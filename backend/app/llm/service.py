import logging
from typing import Any, AsyncGenerator, Dict, List, Optional

from app.features.settings.schemas import AIExecutionMode
from app.llm.errors import CloudModeNotReadyError, CloudProviderRequestError
from app.llm.provider import LLMProvider
from app.llm.providers.mlx import (
    MLXProvider,
    get_create_model_name,
    get_spotlight_model_name,
)
from app.llm.providers.openai_compatible import OpenAICompatibleProvider
from app.llm.types import (
    LLMGenerationOptions,
    LLMMessage,
    LLMModelRole,
    LLMRequest,
    LLMResult,
    LLMStreamChunk,
)

logger = logging.getLogger(__name__)

LLM_PROVIDER_MLX = "mlx"


async def _get_runtime_ai_settings():
    from app.features.settings.service import get_runtime_ai_settings
    return await get_runtime_ai_settings()
LLM_PROVIDER_OPENAI_COMPATIBLE = "openai_compatible"


class LLMService:
    def __init__(self):
        self._providers: Dict[str, LLMProvider] = {}

    async def get_provider_name(self) -> str:
        runtime = await _get_runtime_ai_settings()
        if runtime.execution_mode == AIExecutionMode.CLOUD and runtime.cloud_provider is not None:
            return runtime.cloud_provider.value
        return LLM_PROVIDER_MLX

    async def get_model_name_for_role(self, role: LLMModelRole) -> str:
        runtime = await _get_runtime_ai_settings()
        if runtime.execution_mode == AIExecutionMode.CLOUD:
            if role == LLMModelRole.CREATE:
                return runtime.cloud_create_model or ""
            return runtime.cloud_spotlight_model or ""

        if role == LLMModelRole.CREATE:
            return get_create_model_name()
        return get_spotlight_model_name()

    async def _get_provider(self, runtime_settings=None) -> LLMProvider:
        runtime = runtime_settings or await _get_runtime_ai_settings()

        if runtime.execution_mode == AIExecutionMode.LOCAL:
            cached_provider = self._providers.get(LLM_PROVIDER_MLX)
            if cached_provider is None:
                cached_provider = MLXProvider()
                self._providers[LLM_PROVIDER_MLX] = cached_provider
            return cached_provider

        provider_name = runtime.cloud_provider.value if runtime.cloud_provider is not None else ""
        if provider_name != LLM_PROVIDER_OPENAI_COMPATIBLE:
            raise RuntimeError("Unsupported LLM provider configured: %s" % provider_name)

        return OpenAICompatibleProvider(
            base_url=runtime.cloud_base_url or "",
            api_key=runtime.api_key or "",
        )

    def _normalize_messages(self, messages: Any) -> List[LLMMessage]:
        if not isinstance(messages, list):
            raise ValueError("LLM messages must be provided as a list.")

        normalized_messages: List[LLMMessage] = []
        for raw_message in messages:
            if isinstance(raw_message, LLMMessage):
                normalized_messages.append(raw_message)
                continue
            normalized_messages.append(LLMMessage.model_validate(raw_message))
        return normalized_messages

    async def build_request(
        self,
        messages: Any,
        *,
        role: LLMModelRole,
        max_tokens: int = 512,
        temperature: float = 0.1,
    ) -> LLMRequest:
        return LLMRequest(
            messages=self._normalize_messages(messages),
            model_name=await self.get_model_name_for_role(role),
            options=LLMGenerationOptions(
                max_tokens=max_tokens,
                temperature=temperature,
            ),
        )

    async def generate(
        self,
        messages: Any,
        *,
        role: LLMModelRole,
        max_tokens: int = 512,
        temperature: float = 0.1,
    ) -> LLMResult:
        runtime = await _get_runtime_ai_settings()
        provider = await self._get_provider(runtime)
        request = await self.build_request(
            messages,
            role=role,
            max_tokens=max_tokens,
            temperature=temperature,
        )

        try:
            return await provider.generate(request)
        except CloudModeNotReadyError:
            raise
        except CloudProviderRequestError:
            raise
        except Exception as exc:
            if runtime.execution_mode == AIExecutionMode.CLOUD:
                raise CloudProviderRequestError(str(exc)) from exc
            raise

    async def generate_with_fallback(
        self,
        messages: Any,
        *,
        primary_role: LLMModelRole,
        fallback_role: Optional[LLMModelRole] = None,
        max_tokens: int = 512,
        temperature: float = 0.1,
    ) -> LLMResult:
        try:
            return await self.generate(
                messages,
                role=primary_role,
                max_tokens=max_tokens,
                temperature=temperature,
            )
        except CloudModeNotReadyError:
            raise
        except Exception as primary_exc:
            if fallback_role is None or fallback_role == primary_role:
                raise

            logger.warning(
                "LLM provider request for role %s failed. Retrying with fallback role %s. Error: %s",
                primary_role.value,
                fallback_role.value,
                primary_exc,
            )
            return await self.generate(
                messages,
                role=fallback_role,
                max_tokens=max_tokens,
                temperature=temperature,
            )

    async def stream(
        self,
        messages: Any,
        *,
        role: LLMModelRole,
        max_tokens: int = 512,
        temperature: float = 0.1,
    ) -> AsyncGenerator[LLMStreamChunk, None]:
        runtime = await _get_runtime_ai_settings()
        provider = await self._get_provider(runtime)
        request = await self.build_request(
            messages,
            role=role,
            max_tokens=max_tokens,
            temperature=temperature,
        )

        try:
            async for chunk in provider.stream(request):
                yield chunk
        except CloudModeNotReadyError:
            raise
        except CloudProviderRequestError:
            raise
        except Exception as exc:
            if runtime.execution_mode == AIExecutionMode.CLOUD:
                raise CloudProviderRequestError(str(exc)) from exc
            raise

    async def release(
        self,
        *,
        role: Optional[LLMModelRole] = None,
        model_name: Optional[str] = None,
    ) -> None:
        runtime = await _get_runtime_ai_settings()
        provider = await self._get_provider(runtime)
        resolved_model_name = model_name
        if resolved_model_name is None and role is not None:
            resolved_model_name = await self.get_model_name_for_role(role)
        await provider.release(resolved_model_name)


llm_service = LLMService()


async def get_llm_provider_name() -> str:
    return await llm_service.get_provider_name()
