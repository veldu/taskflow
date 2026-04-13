import pytest

from app.db.models import Widget
from app.features.orchestrator.service import AIOrchestrator
from app.features.orchestrator.support import parse_tool_call_list
from app.schemas.tools import get_tool_names_for_context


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
