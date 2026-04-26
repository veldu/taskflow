import json
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx

from app.llm.errors import CloudProviderRequestError
from app.llm.types import LLMRequest, LLMResult, LLMStreamChunk, LLMUsage


def _extract_text_from_message_content(content: Any) -> str:
    if isinstance(content, str):
        return content

    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text":
                parts.append(str(item.get("text", "")))
        return "".join(parts)

    return ""


def _extract_choice_text(choice: Dict[str, Any]) -> str:
    message = choice.get("message")
    if isinstance(message, dict):
        return _extract_text_from_message_content(message.get("content"))

    delta = choice.get("delta")
    if isinstance(delta, dict):
        return _extract_text_from_message_content(delta.get("content"))

    return ""


def _extract_usage(payload: Dict[str, Any]) -> LLMUsage:
    raw_usage = payload.get("usage")
    if not isinstance(raw_usage, dict):
        return LLMUsage()

    prompt_tokens = int(raw_usage.get("prompt_tokens") or 0)
    completion_tokens = int(raw_usage.get("completion_tokens") or 0)
    total_tokens = int(raw_usage.get("total_tokens") or (prompt_tokens + completion_tokens))
    return LLMUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
    )


class OpenAICompatibleProvider:
    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        timeout_seconds: float = 60.0,
    ):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds

    def _build_headers(self) -> Dict[str, str]:
        return {
            "Authorization": "Bearer {api_key}".format(api_key=self.api_key),
            "Content-Type": "application/json",
        }

    def _build_payload(self, request: LLMRequest, stream: bool) -> Dict[str, Any]:
        return {
            "model": request.model_name,
            "messages": [message.model_dump() for message in request.messages],
            "temperature": request.options.temperature,
            "max_tokens": request.options.max_tokens,
            "stream": stream,
        }

    async def generate(self, request: LLMRequest) -> LLMResult:
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(
                    "{base_url}/chat/completions".format(base_url=self.base_url),
                    headers=self._build_headers(),
                    json=self._build_payload(request, stream=False),
                )
                response.raise_for_status()
        except Exception as exc:
            raise CloudProviderRequestError(
                "The cloud provider request failed: {error}".format(error=str(exc))
            ) from exc

        payload = response.json()
        choices = payload.get("choices") if isinstance(payload, dict) else None
        if not isinstance(choices, list) or not choices:
            raise CloudProviderRequestError("The cloud provider returned an empty completion payload.")

        choice = choices[0] if isinstance(choices[0], dict) else {}
        return LLMResult(
            text=_extract_choice_text(choice),
            finish_reason=str(choice.get("finish_reason") or "stop"),
            usage=_extract_usage(payload),
        )

    async def stream(self, request: LLMRequest) -> AsyncGenerator[LLMStreamChunk, None]:
        accumulated_parts: List[str] = []
        final_usage = LLMUsage()
        finish_reason = "stop"

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                async with client.stream(
                    "POST",
                    "{base_url}/chat/completions".format(base_url=self.base_url),
                    headers=self._build_headers(),
                    json=self._build_payload(request, stream=True),
                ) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue

                        data = line[5:].strip()
                        if data == "[DONE]":
                            break

                        payload = json.loads(data)
                        if not isinstance(payload, dict):
                            continue

                        usage = _extract_usage(payload)
                        if usage.total_tokens > 0:
                            final_usage = usage

                        choices = payload.get("choices")
                        if not isinstance(choices, list) or not choices:
                            continue

                        choice = choices[0] if isinstance(choices[0], dict) else {}
                        delta_text = _extract_choice_text(choice)
                        if delta_text:
                            accumulated_parts.append(delta_text)
                            yield LLMStreamChunk(delta=delta_text, done=False)

                        if choice.get("finish_reason"):
                            finish_reason = str(choice.get("finish_reason"))
        except Exception as exc:
            raise CloudProviderRequestError(
                "The cloud provider streaming request failed: {error}".format(error=str(exc))
            ) from exc

        final_text = "".join(accumulated_parts)
        yield LLMStreamChunk(
            delta="",
            done=True,
            result=LLMResult(
                text=final_text,
                finish_reason=finish_reason,
                usage=final_usage,
            ),
        )

    async def release(self, model_name: Optional[str] = None) -> None:
        return None
