import pytest

from app.features.settings.schemas import AICloudProvider, AIExecutionMode
from app.llm import LLMModelRole, llm_service
from app.llm.errors import CloudModeNotReadyError
from app.llm.providers.mlx import MLXProvider
from app.llm.providers.openai_compatible import OpenAICompatibleProvider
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

    async def fake_runtime():
        return type(
            "_Runtime",
            (),
            {
                "execution_mode": AIExecutionMode.LOCAL,
                "cloud_provider": None,
            },
        )()

    async def fake_get_provider(runtime=None):
        return fake_provider

    monkeypatch.setattr("app.llm.service._get_runtime_ai_settings", fake_runtime)
    monkeypatch.setattr(llm_service, "_get_provider", fake_get_provider)

    result = await llm_service.generate(
        [{"role": "system", "content": "hi"}],
        role=LLMModelRole.SPOTLIGHT,
        max_tokens=128,
        temperature=0.2,
    )

    assert result.text == "ok"
    assert result.usage.total_tokens == 0
    assert fake_provider.generated_requests[0].model_name == await llm_service.get_model_name_for_role(LLMModelRole.SPOTLIGHT)


@pytest.mark.asyncio
async def test_llm_service_stream_yields_chunks(monkeypatch):
    fake_provider = _FakeProvider()

    async def fake_runtime():
        return type(
            "_Runtime",
            (),
            {
                "execution_mode": AIExecutionMode.LOCAL,
                "cloud_provider": None,
            },
        )()

    async def fake_get_provider(runtime=None):
        return fake_provider

    monkeypatch.setattr("app.llm.service._get_runtime_ai_settings", fake_runtime)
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

    async def fake_runtime():
        return type(
            "_Runtime",
            (),
            {
                "execution_mode": AIExecutionMode.LOCAL,
                "cloud_provider": None,
            },
        )()

    async def fake_get_provider(runtime=None):
        return fake_provider

    monkeypatch.setattr("app.llm.service._get_runtime_ai_settings", fake_runtime)
    monkeypatch.setattr(llm_service, "_get_provider", fake_get_provider)

    await llm_service.release(role=LLMModelRole.CREATE)

    assert fake_provider.released_model_names == [await llm_service.get_model_name_for_role(LLMModelRole.CREATE)]


@pytest.mark.asyncio
async def test_llm_service_selects_local_provider_from_runtime():
    provider = await llm_service._get_provider(
        type(
            "_Runtime",
            (),
            {
                "execution_mode": AIExecutionMode.LOCAL,
                "cloud_provider": None,
            },
        )()
    )

    assert isinstance(provider, MLXProvider)


@pytest.mark.asyncio
async def test_llm_service_selects_openai_compatible_provider_from_runtime():
    provider = await llm_service._get_provider(
        type(
            "_Runtime",
            (),
            {
                "execution_mode": AIExecutionMode.CLOUD,
                "cloud_provider": AICloudProvider.OPENAI_COMPATIBLE,
                "cloud_base_url": "https://api.openai.com/v1",
                "api_key": "secret",
            },
        )()
    )

    assert isinstance(provider, OpenAICompatibleProvider)


@pytest.mark.asyncio
async def test_llm_service_propagates_cloud_not_ready(monkeypatch):
    async def fake_runtime():
        raise CloudModeNotReadyError(reason="missing_api_key")

    monkeypatch.setattr("app.llm.service._get_runtime_ai_settings", fake_runtime)

    with pytest.raises(CloudModeNotReadyError):
        await llm_service.generate(
            [{"role": "user", "content": "hello"}],
            role=LLMModelRole.SPOTLIGHT,
        )
