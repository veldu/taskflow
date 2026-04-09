from typing import AsyncGenerator, Optional, Protocol

from app.llm.types import LLMRequest, LLMResult, LLMStreamChunk


class LLMProvider(Protocol):
    async def generate(self, request: LLMRequest) -> LLMResult:
        ...

    async def stream(self, request: LLMRequest) -> AsyncGenerator[LLMStreamChunk, None]:
        ...

    async def release(self, model_name: Optional[str] = None) -> None:
        ...

