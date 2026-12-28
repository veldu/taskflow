import pytest

from app.db.models import Widget
from app.features.orchestrator.content_enrichment import RichContentEnricher
from app.features.orchestrator.service import AIOrchestrator
from app.llm.types import LLMResult
from app.schemas.tools import ManageTaskTool, UpdateNoteContentTool


def test_rich_content_enricher_skips_expansion_for_brief_requests():
    enricher = RichContentEnricher()

    assert enricher._should_expand("task", "Reservar vuelos y hotel", "hazlo breve") is False


def test_rich_content_enricher_expands_shallow_structured_task_when_user_wants_guide():
    enricher = RichContentEnricher()
    raw_text = (
        "Guia para buscar vuelos baratos:\n\n"
        "1. Utiliza comparadores de vuelos.\n"
        "2. Se flexible con las fechas.\n"
        "3. Activa alertas de precios."
    )

    assert enricher._should_expand("task", raw_text, "quiero una guia mas completa para hacerlo") is True


def test_rich_content_enricher_expands_basic_task_list_by_default():
    enricher = RichContentEnricher()
    raw_text = (
        "Guia para buscar vuelos baratos:\n\n"
        "1. Utiliza comparadores de vuelos.\n"
        "2. Se flexible con las fechas.\n"
        "3. Activa alertas de precios.\n"
        "4. Reserva con antelacion."
    )

    assert enricher._should_expand("task", raw_text, "creame una tarea con una descripcion para hacerlo") is True


@pytest.mark.asyncio
async def test_process_user_intent_expands_note_content_before_render(monkeypatch: pytest.MonkeyPatch):
    orchestrator = AIOrchestrator()
    widgets = [
        Widget(
            id="note-1",
            workspace_id="ws-1",
            type="notes",
            name="Plan",
            config={"content": ""},
            layout={},
        )
    ]
    captured = {}

    async def _fake_get_widgets(_session, _workspace_id, archived=False):
        return [] if archived else widgets

    async def _fake_generate_with_retry(*_args, **_kwargs):
        return (
            [
                UpdateNoteContentTool(
                    tool_name="UpdateNoteContentTool",
                    widget_id="note-1",
                    action="replace",
                    content="Plan del viaje a Japon",
                )
            ],
            '[{"tool_name":"UpdateNoteContentTool"}]',
        )

    async def _fake_build_focused_kanban_tasks(_session, _focused_widget_id):
        return None

    async def _fake_llm_generate(messages, *, role, max_tokens=512, temperature=0.1):
        assert role.value == "spotlight"
        assert max_tokens >= 700
        assert temperature >= 0.6
        assert "Plan del viaje a Japon" in messages[-1]["content"]
        return LLMResult(
            text="# Viaje a Japon\n\n## Objetivo\n\nOrganizar reservas y documentacion.\n\n- Revisar vuelos\n- Confirmar hoteles",
        )

    async def _fake_execute_tool(tool, _context):
        captured["content"] = tool.content
        return [{"operation": "UPDATE", "widget_id": "note-1", "patch": {"content": tool.content}}]

    monkeypatch.setattr(orchestrator, "_get_widgets", _fake_get_widgets)
    monkeypatch.setattr(orchestrator, "_generate_with_retry", _fake_generate_with_retry)
    monkeypatch.setattr(orchestrator, "_build_focused_kanban_tasks", _fake_build_focused_kanban_tasks)
    monkeypatch.setattr("app.features.orchestrator.content_enrichment.llm_service.generate", _fake_llm_generate)
    monkeypatch.setattr("app.features.orchestrator.service.execute_tool", _fake_execute_tool)

    result = await orchestrator.process_user_intent(
        "quiero una nota mas completa para el viaje a japon",
        "ws-1",
        object(),
        focused_widget_id="note-1",
    )

    assert result["status"] == "success"
    assert "<h1>Viaje a Japon</h1>" in captured["content"]
    assert "<li>Revisar vuelos</li>" in captured["content"]


@pytest.mark.asyncio
async def test_process_user_intent_expands_task_description(monkeypatch: pytest.MonkeyPatch):
    orchestrator = AIOrchestrator()
    widgets = [
        Widget(
            id="task-list-1",
            workspace_id="ws-1",
            type="task_list",
            name="Sprint",
            config={"filters": {}},
            layout={},
        )
    ]
    captured = {}

    async def _fake_get_widgets(_session, _workspace_id, archived=False):
        return [] if archived else widgets

    async def _fake_generate_with_retry(*_args, **_kwargs):
        return (
            [
                ManageTaskTool(
                    tool_name="ManageTaskTool",
                    widget_id="task-list-1",
                    action="create",
                    title="Preparar lanzamiento",
                    description="Coordinar assets y copy",
                )
            ],
            '[{"tool_name":"ManageTaskTool"}]',
        )

    async def _fake_build_focused_kanban_tasks(_session, _focused_widget_id):
        return None

    async def _fake_build_workspace_domain_context(_session, _workspace_id):
        return {}

    async def _fake_llm_generate(messages, *, role, max_tokens=512, temperature=0.1):
        assert role.value == "spotlight"
        assert max_tokens >= 420
        assert temperature >= 0.5
        assert "Coordinar assets y copy" in messages[-1]["content"]
        return LLMResult(
            text="## Objetivo\n\nAlinear los materiales del lanzamiento.\n\n- Confirmar assets finales\n- Validar copy principal\n- Dejar claro el siguiente paso",
        )

    async def _fake_execute_tool(tool, _context):
        captured["description"] = tool.description
        return [{"operation": "KANBAN_TASK_CREATED", "widget_id": "task-list-1", "patch": {"task": {}}}]

    monkeypatch.setattr(orchestrator, "_get_widgets", _fake_get_widgets)
    monkeypatch.setattr(orchestrator, "_generate_with_retry", _fake_generate_with_retry)
    monkeypatch.setattr(orchestrator, "_build_focused_kanban_tasks", _fake_build_focused_kanban_tasks)
    monkeypatch.setattr(orchestrator, "_build_workspace_domain_context", _fake_build_workspace_domain_context)
    monkeypatch.setattr("app.features.orchestrator.content_enrichment.llm_service.generate", _fake_llm_generate)
    monkeypatch.setattr("app.features.orchestrator.service.execute_tool", _fake_execute_tool)

    result = await orchestrator.process_user_intent(
        "pon una descripcion mejor para preparar el lanzamiento",
        "ws-1",
        object(),
        focused_widget_id="task-list-1",
    )

    assert result["status"] == "success"
    assert "<h2>Objetivo</h2>" in captured["description"]
    assert "<li>Confirmar assets finales</li>" in captured["description"]
