import pytest

from app.llm.providers.openai_compatible import OpenAICompatibleProvider
from app.llm.types import LLMGenerationOptions, LLMRequest


class _FakeResponse:
    def __init__(self, payload=None, lines=None):
        self._payload = payload or {}
        self._lines = lines or []

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload

    async def aiter_lines(self):
        for line in self._lines:
            yield line


class _FakeStreamContext:
    def __init__(self, response):
        self.response = response

    async def __aenter__(self):
        return self.response

    async def __aexit__(self, exc_type, exc, tb):
        return False


class _FakeAsyncClient:
    def __init__(self, response=None, stream_response=None, **kwargs):
        self.response = response
        self.stream_response = stream_response

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def post(self, url, headers=None, json=None):
        return self.response

    def stream(self, method, url, headers=None, json=None):
        return _FakeStreamContext(self.stream_response)


@pytest.mark.asyncio
async def test_openai_compatible_provider_generate_returns_structured_result(monkeypatch):
    response = _FakeResponse(
        payload={
            "choices": [
                {
                    "message": {"content": "hello from cloud"},
                    "finish_reason": "stop",
                }
            ],
            "usage": {
                "prompt_tokens": 11,
                "completion_tokens": 7,
                "total_tokens": 18,
            },
        }
    )

    monkeypatch.setattr(
        "app.llm.providers.openai_compatible.httpx.AsyncClient",
        lambda **kwargs: _FakeAsyncClient(response=response),
    )

    provider = OpenAICompatibleProvider(base_url="https://api.openai.com/v1", api_key="secret")
    result = await provider.generate(
        LLMRequest(
            messages=[{"role": "user", "content": "hello"}],
            model_name="gpt-4.1-mini",
            options=LLMGenerationOptions(),
        )
    )

    assert result.text == "hello from cloud"
    assert result.usage.total_tokens == 18


@pytest.mark.asyncio
async def test_openai_compatible_provider_stream_yields_chunks(monkeypatch):
    stream_response = _FakeResponse(
        lines=[
            'data: {"choices":[{"delta":{"content":"hello "},"finish_reason":null}]}',
            'data: {"choices":[{"delta":{"content":"world"},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":2,"total_tokens":6}}',
            'data: [DONE]',
        ]
    )

    monkeypatch.setattr(
        "app.llm.providers.openai_compatible.httpx.AsyncClient",
        lambda **kwargs: _FakeAsyncClient(stream_response=stream_response),
    )

    provider = OpenAICompatibleProvider(base_url="https://api.openai.com/v1", api_key="secret")
    chunks = []

    async for chunk in provider.stream(
        LLMRequest(
            messages=[{"role": "user", "content": "hello"}],
            model_name="gpt-4.1-mini",
            options=LLMGenerationOptions(),
        )
    ):
        chunks.append(chunk)

    assert [chunk.delta for chunk in chunks] == ["hello ", "world", ""]
    assert chunks[-1].done is True
    assert chunks[-1].result is not None
    assert chunks[-1].result.text == "hello world"
    assert chunks[-1].result.usage.total_tokens == 6
