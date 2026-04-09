import pytest

from app.engine.mlx_engine import MLXEngineRegistry, get_create_model_path, get_spotlight_model_path
from app.features import workspace_creation as workspace_creation_service
from app.features.orchestrator.service import AIOrchestrator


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

    async def generate_response(self, prompt, max_tokens=512, temperature=0.1):
        self.generate_calls += 1
        self.model = object()
        self.tokenizer = object()
        return self.model_path


@pytest.mark.asyncio
async def test_generate_response_with_fallback_uses_spotlight_after_create_failure(monkeypatch):
    registry = MLXEngineRegistry()
    calls = []

    async def fake_generate_response(prompt, max_tokens=512, temperature=0.1, model_path=None):
        calls.append(model_path)
        if model_path == "create-14b":
            raise RuntimeError("load failed")
        return "ok"

    monkeypatch.setattr(registry, "generate_response", fake_generate_response)

    response = await registry.generate_response_with_fallback(
        [{"role": "system", "content": "hi"}],
        max_tokens=64,
        temperature=0.0,
        primary_model_path="create-14b",
        fallback_model_path="spotlight-7b",
    )

    assert response == "ok"
    assert calls == ["create-14b", "spotlight-7b"]


@pytest.mark.asyncio
async def test_generate_response_enforces_single_resident_model(monkeypatch):
    registry = MLXEngineRegistry()
    spotlight_engine = _FakeResidentEngine("spotlight-7b", loaded=True)
    create_engine = _FakeResidentEngine("create-14b", loaded=False)
    registry._engines = {
        "spotlight-7b": spotlight_engine,
        "create-14b": create_engine,
    }

    async def fake_get_engine(model_path=None):
        return registry._engines[model_path]

    monkeypatch.setattr(registry, "_get_engine", fake_get_engine)

    response = await registry.generate_response(
        [{"role": "system", "content": "hi"}],
        model_path="create-14b",
    )

    assert response == "create-14b"
    assert spotlight_engine.unload_calls
    assert spotlight_engine.model is None
    assert create_engine.generate_calls == 1


@pytest.mark.asyncio
async def test_unload_model_releases_explicit_model():
    registry = MLXEngineRegistry()
    create_engine = _FakeResidentEngine("create-14b", loaded=True)
    registry._engines = {
        "create-14b": create_engine,
    }

    await registry.unload_model("create-14b")

    assert create_engine.unload_calls == ["explicit release after request completion"]
    assert create_engine.model is None


@pytest.mark.asyncio
async def test_generate_strategy_result_uses_create_model_route(monkeypatch):
    monkeypatch.setenv("TASKFLOW_MLX_CREATE_MODEL", "create-14b")
    monkeypatch.setenv("TASKFLOW_MLX_SPOTLIGHT_MODEL", "spotlight-7b")
    calls = []

    async def fake_generate_response_with_fallback(prompt, **kwargs):
        calls.append(kwargs)
        return (
            '{"archetype":"single_execution_flow","confidence":0.9,'
            '"source_of_truth":"Keep work aligned.","structure_decisions":["Use one flow."],'
            '"user_proposal":"Proposal ready.","blueprint_seed":{},'
            '"reasoning_notes_internal":"ok"}'
        )

    monkeypatch.setattr(
        "app.engine.mlx_engine.engine.generate_response_with_fallback",
        fake_generate_response_with_fallback,
    )

    result = await workspace_creation_service._generate_strategy_result(
        {"workspace_goal": "Coordinate work."},
        [{"role": "user", "content": "Coordinate work."}],
    )

    assert result.archetype == "single_execution_flow"
    assert calls[0]["primary_model_path"] == get_create_model_path()
    assert calls[0]["fallback_model_path"] == get_spotlight_model_path()


@pytest.mark.asyncio
async def test_orchestrator_uses_spotlight_model_route(monkeypatch):
    monkeypatch.setenv("TASKFLOW_MLX_SPOTLIGHT_MODEL", "spotlight-7b")
    orchestrator = AIOrchestrator()
    model_paths = []

    async def fake_generate_response(prompt, max_tokens=512, temperature=0.1, model_path=None):
        model_paths.append(model_path)
        return "{}"

    monkeypatch.setattr("app.features.orchestrator.service.prompts.build_system_prompt", lambda *args, **kwargs: "system prompt")
    monkeypatch.setattr("app.engine.mlx_engine.engine.generate_response", fake_generate_response)
    monkeypatch.setattr(orchestrator, "_parse_and_validate", lambda text: "parsed")

    result = await orchestrator._generate_with_retry("Organize the workspace.", widgets=[])

    assert result == "parsed"
    assert model_paths == [get_spotlight_model_path()]
