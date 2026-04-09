import logging
import os
from typing import Any, AsyncGenerator, Dict, List, Optional

from app.llm.provider import LLMProvider
from app.llm.providers.mlx import MLXProvider, get_create_model_name, get_spotlight_model_name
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


class LLMService:
    def __init__(self):
        self._providers: Dict[str, LLMProvider] = {}

    def get_provider_name(self) -> str:
        configured_provider = os.getenv("TASKFLOW_LLM_PROVIDER", "").strip().lower()
        if configured_provider:
            return configured_provider
        return LLM_PROVIDER_MLX

    def get_model_name_for_role(self, role: LLMModelRole) -> str:
        if role == LLMModelRole.CREATE:
            return get_create_model_name()
        return get_spotlight_model_name()

    async def _get_provider(self) -> LLMProvider:
        provider_name = self.get_provider_name()
        cached_provider = self._providers.get(provider_name)
        if cached_provider is not None:
            return cached_provider

        if provider_name == LLM_PROVIDER_MLX:
            provider = MLXProvider()
            self._providers[provider_name] = provider
            return provider

        raise RuntimeError("Unsupported LLM provider configured: %s" % provider_name)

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

    def build_request(
        self,
        messages: Any,
        *,
        role: LLMModelRole,
        max_tokens: int = 512,
        temperature: float = 0.1,
    ) -> LLMRequest:
        return LLMRequest(
            messages=self._normalize_messages(messages),
            model_name=self.get_model_name_for_role(role),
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
        provider = await self._get_provider()
        request = self.build_request(
            messages,
            role=role,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        return await provider.generate(request)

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
        provider = await self._get_provider()
        request = self.build_request(
            messages,
            role=role,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        async for chunk in provider.stream(request):
            yield chunk

    async def release(
        self,
        *,
        role: Optional[LLMModelRole] = None,
        model_name: Optional[str] = None,
    ) -> None:
        provider = await self._get_provider()
        resolved_model_name = model_name
        if resolved_model_name is None and role is not None:
            resolved_model_name = self.get_model_name_for_role(role)
        await provider.release(resolved_model_name)


llm_service = LLMService()


def get_llm_provider_name() -> str:
    return llm_service.get_provider_name()

