from typing import Any, Dict, List, Optional, Union

from app.llm.providers.mlx import (
    DEFAULT_CREATE_MODEL_NAME as DEFAULT_CREATE_MODEL_PATH,
    DEFAULT_SPOTLIGHT_MODEL_NAME as DEFAULT_SPOTLIGHT_MODEL_PATH,
    MLXProvider,
    get_create_model_name,
    get_spotlight_model_name,
)
from app.llm.types import LLMGenerationOptions, LLMMessage, LLMRequest


def get_spotlight_model_path() -> str:
    return get_spotlight_model_name()


def get_create_model_path() -> str:
    return get_create_model_name()


class MLXEngineRegistry:
    def __init__(self, ttl_seconds: int = 600):
        self._provider = MLXProvider(ttl_seconds=ttl_seconds)

    @property
    def _engines(self):
        return self._provider._engines

    @_engines.setter
    def _engines(self, value):
        self._provider._engines = value

    async def _get_engine(self, model_path: Optional[str] = None):
        return await self._provider._get_engine(model_path or get_spotlight_model_path())

    async def generate_response(
        self,
        prompt: Union[str, List[Dict[str, str]]],
        max_tokens: int = 512,
        temperature: float = 0.1,
        model_path: Optional[str] = None,
    ) -> str:
        if isinstance(prompt, str):
            messages = [LLMMessage(role="user", content=prompt)]
        else:
            messages = [LLMMessage.model_validate(message) for message in prompt]
        request = LLMRequest(
            messages=messages,
            model_name=(model_path or get_spotlight_model_path()).strip() or get_spotlight_model_path(),
            options=LLMGenerationOptions(
                max_tokens=max_tokens,
                temperature=temperature,
            ),
        )
        result = await self._provider.generate(request)
        return result.text

    async def generate_response_with_fallback(
        self,
        prompt: Union[str, List[Dict[str, str]]],
        *,
        max_tokens: int = 512,
        temperature: float = 0.1,
        primary_model_path: str,
        fallback_model_path: Optional[str] = None,
    ) -> str:
        try:
            return await self.generate_response(
                prompt,
                max_tokens=max_tokens,
                temperature=temperature,
                model_path=primary_model_path,
            )
        except Exception:
            clean_fallback = (fallback_model_path or "").strip()
            if not clean_fallback or clean_fallback == primary_model_path:
                raise
            return await self.generate_response(
                prompt,
                max_tokens=max_tokens,
                temperature=temperature,
                model_path=clean_fallback,
            )

    async def unload_model(self, model_path: Optional[str]) -> None:
        await self._provider.release(model_path)


engine = MLXEngineRegistry()

