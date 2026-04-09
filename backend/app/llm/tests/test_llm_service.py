import pytest

from app.llm import LLMModelRole, llm_service
from app.llm.types import LLMResult, LLMStreamChunk


class _FakeProvider:
    def __init__(self):
        self.generated_requests = []
        self.released_model_names = []

    async def generate(self, request):
        self.generated_requests.append(request)
        return LLMResult(text="ok")

    async def stream(self, request):
        self.generated_requests.append(request)
        yield LLMStreamChunk(delta="ok", done=True, result=LLMResult(text="ok"))

    async def release(self, model_name=None):
        self.released_model_names.append(model_name)


@pytest.mark.asyncio
async def test_llm_service_generate_returns_structured_result(monkeypatch):
    fake_provider = _FakeProvider()

    async def fake_get_provider():
        return fake_provider

    monkeypatch.setattr(llm_service, "_get_provider", fake_get_provider)

    result = await llm_service.generate(
        [{"role": "system", "content": "hi"}],
        role=LLMModelRole.SPOTLIGHT,
        max_tokens=128,
        temperature=0.2,
    )

    assert result.text == "ok"
    assert result.usage.total_tokens == 0
    assert fake_provider.generated_requests[0].model_name == llm_service.get_model_name_for_role(LLMModelRole.SPOTLIGHT)


@pytest.mark.asyncio
async def test_llm_service_stream_yields_chunks(monkeypatch):
    fake_provider = _FakeProvider()

    async def fake_get_provider():
        return fake_provider

    monkeypatch.setattr(llm_service, "_get_provider", fake_get_provider)

    chunks = []
    async for chunk in llm_service.stream(
        [{"role": "user", "content": "hello"}],
        role=LLMModelRole.CREATE,
    ):
        chunks.append(chunk)

    assert len(chunks) == 1
    assert chunks[0].done is True
    assert chunks[0].result is not None
    assert chunks[0].result.text == "ok"


@pytest.mark.asyncio
async def test_llm_service_release_resolves_model_name_from_role(monkeypatch):
    fake_provider = _FakeProvider()

    async def fake_get_provider():
        return fake_provider

    monkeypatch.setattr(llm_service, "_get_provider", fake_get_provider)

    await llm_service.release(role=LLMModelRole.CREATE)

    assert fake_provider.released_model_names == [llm_service.get_model_name_for_role(LLMModelRole.CREATE)]
