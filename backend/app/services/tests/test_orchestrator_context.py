import pytest

from app.db.models import Widget
from app.features.orchestrator.service import AIOrchestrator
from app.features.orchestrator.support import parse_tool_call_list
from app.schemas.tools import ArchiveWidgetTool, CreateWidgetTool, ManageTaskTool, get_tool_names_for_context


def test_orchestrator_resolves_notes_focus_context():
    orchestrator = AIOrchestrator()
    widget = Widget(id="note-1", workspace_id="ws-1", type="notes", name="Note", config={}, layout={})

    assert orchestrator._resolve_tool_context(widget) == "focused_notes"


def test_orchestrator_resolves_global_without_focus():
    orchestrator = AIOrchestrator()

    assert orchestrator._resolve_tool_context(None) == "global"


def test_tool_names_for_calendar_context_include_only_calendar_and_time_tools():
    tool_names = get_tool_names_for_context("focused_calendar")

    assert "CreateWidgetTool" in tool_names
    assert "ManageCalendarEventTool" in tool_names
    assert "ManageTaskTimeTool" in tool_names
    assert "UpdateNoteContentTool" not in tool_names
    assert "ManageKanbanColumnTool" not in tool_names


def test_parse_tool_call_list_rejects_tool_outside_current_context():
    with pytest.raises(ValueError):
        parse_tool_call_list(
            '[{"tool_name":"UpdateNoteContentTool","action":"replace","content":"hola"}]',
            "focused_calendar",
        )


def test_orchestrator_detects_dangerous_archive_and_recreate_pattern():
    orchestrator = AIOrchestrator()
    widgets = [
        Widget(
            id="board-1",
            workspace_id="ws-1",
            type="kanban",
            name="Organización viaje a Japón",
            config={},
            layout={},
        )
    ]
    tool_calls = [
        ArchiveWidgetTool(
            tool_name="ArchiveWidgetTool",
            widget_type="kanban",
            widget_id="board-1",
            widget_name="Organización viaje a Japón",
        ),
        CreateWidgetTool(
            tool_name="CreateWidgetTool",
            widget_type="kanban",
            widget_name="Organización viaje a Japón",
            initial_columns=["Pendientes", "Reservas"],
        ),
    ]

    message = orchestrator._detect_dangerous_recreation(
        tool_calls,
        widgets,
        "pon estas columnas en el kanban de japon",
        None,
    )

    assert message is not None
    assert "No voy a recrear ese kanban" in message
    assert "Pon el focus en ese kanban o dime su nombre exacto." in message


def test_orchestrator_builds_focus_guidance_for_task_tools():
    orchestrator = AIOrchestrator()
    tool = ManageTaskTool(
        tool_name="ManageTaskTool",
        action="create",
        title="Reservar vuelos",
    )

    message = orchestrator._focus_guidance_for_tool(tool)

    assert message == (
        "Para gestionar esas tareas, pon el focus en un kanban o una lista de tareas. "
        "Si no, dime su nombre exacto."
    )


@pytest.mark.asyncio
async def test_process_user_intent_returns_helpful_message_for_dangerous_recreation(monkeypatch: pytest.MonkeyPatch):
    orchestrator = AIOrchestrator()
    widgets = [
        Widget(
            id="board-1",
            workspace_id="ws-1",
            type="kanban",
            name="Organización viaje a Japón",
            config={},
            layout={},
        )
    ]
    tool_calls = [
        ArchiveWidgetTool(
            tool_name="ArchiveWidgetTool",
            widget_type="kanban",
            widget_id="board-1",
            widget_name="Organización viaje a Japón",
        ),
        CreateWidgetTool(
            tool_name="CreateWidgetTool",
            widget_type="kanban",
            widget_name="Organización viaje a Japón",
            initial_columns=["Pendientes", "En progreso", "Reservas", "Documentación"],
        ),
    ]

    async def _fake_get_widgets(_session, _workspace_id, archived=False):
        return [] if archived else widgets

    async def _fake_generate_with_retry(*_args, **_kwargs):
        return tool_calls, '[{"tool_name":"ArchiveWidgetTool"},{"tool_name":"CreateWidgetTool"}]'

    monkeypatch.setattr(orchestrator, "_get_widgets", _fake_get_widgets)
    monkeypatch.setattr(orchestrator, "_generate_with_retry", _fake_generate_with_retry)

    result = await orchestrator.process_user_intent(
        "pon estas columnas en el kanban de japon",
        "ws-1",
        object(),
    )

    assert result["status"] == "success"
    assert result["mutations"] == []
    assert "No voy a recrear ese kanban" in result["ai_message"]
