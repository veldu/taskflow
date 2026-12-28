import pytest

from app.features import workspace_creation as workspace_creation_service
from app.features.settings.schemas import AIExecutionMode
from app.features.orchestrator.service import AIOrchestrator
from app.llm import LLMModelRole, llm_service
from app.llm.providers.mlx import MLXProvider, get_create_model_name, get_spotlight_model_name
from app.llm.types import LLMGenerationOptions, LLMRequest, LLMResult, LLMStreamChunk


class _FakeResidentEngine:
    def __init__(self, model_path, loaded=False):
        self.model_path = model_path
        self.model = object() if loaded else None
        self.tokenizer = object() if loaded else None
        self.unload_calls = []
        self.generate_calls = 0

    async def unload(self, reason=""):
        self.unload_calls.append(reason)
        self.model = None
        self.tokenizer = None

    async def generate(self, request):
        self.generate_calls += 1
        self.model = object()
        self.tokenizer = object()
        return LLMResult(text=self.model_path)


@pytest.fixture(autouse=True)
def _stub_runtime_settings(monkeypatch):
    async def fake_runtime():
        return type(
            "_Runtime",
            (),
            {
                "execution_mode": AIExecutionMode.LOCAL,
                "cloud_provider": None,
            },
        )()

    monkeypatch.setattr("app.llm.service._get_runtime_ai_settings", fake_runtime)


@pytest.mark.asyncio
async def test_llm_service_generate_with_fallback_uses_spotlight_after_create_failure(monkeypatch):
    calls = []

    async def fake_generate(messages, *, role, max_tokens=512, temperature=0.1):
        calls.append(role)
        if role == LLMModelRole.CREATE:
            raise RuntimeError("load failed")
        return LLMResult(text="ok")

    monkeypatch.setattr(llm_service, "generate", fake_generate)

    response = await llm_service.generate_with_fallback(
        [{"role": "system", "content": "hi"}],
        max_tokens=64,
        temperature=0.0,
        primary_role=LLMModelRole.CREATE,
        fallback_role=LLMModelRole.SPOTLIGHT,
    )

    assert response.text == "ok"
    assert calls == [LLMModelRole.CREATE, LLMModelRole.SPOTLIGHT]


@pytest.mark.asyncio
async def test_mlx_provider_enforces_single_resident_model(monkeypatch):
    provider = MLXProvider()
    spotlight_engine = _FakeResidentEngine("spotlight-7b", loaded=True)
    create_engine = _FakeResidentEngine("create-14b", loaded=False)
    provider._engines = {
        "spotlight-7b": spotlight_engine,
        "create-14b": create_engine,
    }

    async def fake_get_engine(model_name):
        return provider._engines[model_name]

    monkeypatch.setattr(provider, "_get_engine", fake_get_engine)

    response = await provider.generate(
        LLMRequest(
            messages=[{"role": "system", "content": "hi"}],
            model_name="create-14b",
            options=LLMGenerationOptions(),
        ),
    )

    assert response.text == "create-14b"
    assert spotlight_engine.unload_calls
    assert spotlight_engine.model is None
    assert create_engine.generate_calls == 1


@pytest.mark.asyncio
async def test_mlx_provider_release_releases_explicit_model():
    provider = MLXProvider()
    create_engine = _FakeResidentEngine("create-14b", loaded=True)
    provider._engines = {
        "create-14b": create_engine,
    }

    await provider.release("create-14b")

    assert create_engine.unload_calls == ["explicit release after request completion"]
    assert create_engine.model is None


@pytest.mark.asyncio
async def test_llm_service_stream_returns_async_generator(monkeypatch):
    async def fake_stream(messages, *, role, max_tokens=512, temperature=0.1):
        yield LLMStreamChunk(delta="hello ", done=False)
        yield LLMStreamChunk(delta="world", done=True, result=LLMResult(text="hello world"))

    monkeypatch.setattr(llm_service, "stream", fake_stream)

    chunks = []
    async for chunk in llm_service.stream(
        [{"role": "system", "content": "hi"}],
        role=LLMModelRole.SPOTLIGHT,
    ):
        chunks.append(chunk)

    assert [chunk.delta for chunk in chunks] == ["hello ", "world"]
    assert chunks[-1].done is True
    assert chunks[-1].result is not None
    assert chunks[-1].result.text == "hello world"


@pytest.mark.asyncio
async def test_generate_strategy_result_uses_create_model_route(monkeypatch):
    monkeypatch.setenv("TASKFLOW_LLM_CREATE_MODEL", "create-14b")
    monkeypatch.setenv("TASKFLOW_LLM_SPOTLIGHT_MODEL", "spotlight-7b")
    calls = []

    async def fake_generate_with_fallback(prompt, **kwargs):
        calls.append(kwargs)
        return LLMResult(
            text=(
                '{"archetype":"single_execution_flow","confidence":0.9,'
                '"source_of_truth":"Keep work aligned.","structure_decisions":["Use one flow."],'
                '"user_proposal":"Proposal ready.","blueprint_seed":{},'
                '"reasoning_notes_internal":"ok"}'
            )
        )

    monkeypatch.setattr(
        "app.features.workspace_creation.draft.llm_service.generate_with_fallback",
        fake_generate_with_fallback,
    )

    result = await workspace_creation_service._generate_strategy_result(
        {"workspace_goal": "Coordinate work."},
        [{"role": "user", "content": "Coordinate work."}],
    )

    assert result.archetype == "single_execution_flow"
    assert calls[0]["primary_role"] == LLMModelRole.CREATE
    assert calls[0]["fallback_role"] == LLMModelRole.SPOTLIGHT


@pytest.mark.asyncio
async def test_orchestrator_uses_spotlight_model_route(monkeypatch):
    orchestrator = AIOrchestrator()
    roles = []

    async def fake_generate(prompt, *, role, max_tokens=512, temperature=0.1):
        roles.append(role)
        return LLMResult(text="{}")

    monkeypatch.setattr("app.features.orchestrator.service.prompts.build_system_prompt", lambda *args, **kwargs: "system prompt")
    monkeypatch.setattr("app.features.orchestrator.service.llm_service.generate", fake_generate)
    monkeypatch.setattr(orchestrator, "_parse_and_validate", lambda text, tool_context: "parsed")

    result = await orchestrator._generate_with_retry("Organize the workspace.", widgets=[], tool_context="global")

    assert result == ("parsed", "{}")
    assert roles == [LLMModelRole.SPOTLIGHT]


def test_llm_model_name_resolution_supports_legacy_env(monkeypatch):
    monkeypatch.delenv("TASKFLOW_LLM_CREATE_MODEL", raising=False)
    monkeypatch.delenv("TASKFLOW_LLM_SPOTLIGHT_MODEL", raising=False)
    monkeypatch.setenv("TASKFLOW_MLX_CREATE_MODEL", "legacy-create")
    monkeypatch.setenv("TASKFLOW_MLX_SPOTLIGHT_MODEL", "legacy-spotlight")

    assert get_create_model_name() == "legacy-create"
    assert get_spotlight_model_name() == "legacy-spotlight"
