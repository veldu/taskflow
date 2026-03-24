from datetime import datetime

import pytest

from app.db.models import Widget
from app.schemas.tools import ManageWidgetTool, UpdateNoteContentTool
from app.services.orchestrator_handlers import (
    OrchestratorExecutionContext,
    execute_tool,
    serialize_kanban_task,
)


class _FakeSession:
    def __init__(self):
        self.added = []
        self.commits = 0
        self.refreshes = []

    def add(self, instance):
        self.added.append(instance)

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        self.refreshes.append(instance)


def _build_context(session, *, widgets=None):
    widget_list = widgets or []

    async def get_widgets(_session, _workspace_id, _archived):
        return widget_list

    def resolve_target(_widget_id, _widget_name, widgets):
        return widgets[0]

    async def get_widget_by_id(_session, _workspace_id, _widget_id, _expected_type):
        return widget_list[0]

    return OrchestratorExecutionContext(
        session=session,
        workspace_id="ws-1",
        viewport_center={"x": 600, "y": 500},
        get_widgets=get_widgets,
        resolve_target=resolve_target,
        get_widget_by_id=get_widget_by_id,
    )


@pytest.mark.asyncio
async def test_execute_tool_handles_widget_create():
    session = _FakeSession()
    context = _build_context(session)
    tool = ManageWidgetTool(
        tool_name="ManageWidgetTool",
        action="create",
        widget_type="notes",
        widget_name="Daily Notes",
        initial_content="<p>hola</p>",
    )

    mutations = await execute_tool(tool, context)

    assert len(mutations) == 1
    assert mutations[0]["operation"] == "CREATE"
    assert mutations[0]["patch"]["title"] == "Daily Notes"
    assert mutations[0]["patch"]["layout"] == {"x": 325.0, "y": 200.0, "w": 550, "h": 600, "zIndex": 100}
    assert session.commits == 1
    assert len(session.added) == 1


@pytest.mark.asyncio
async def test_execute_tool_handles_note_append():
    session = _FakeSession()
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "Linea 1"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = UpdateNoteContentTool(
        tool_name="UpdateNoteContentTool",
        widget_name="Inbox",
        action="append",
        content="Linea 2",
    )

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "UPDATE",
            "widget_id": "widget-1",
            "patch": {"content": "Linea 1\nLinea 2"},
        }
    ]
    assert widget.config["content"] == "Linea 1\nLinea 2"
    assert session.commits == 1


def test_serialize_kanban_task_without_model_dump():
    class _Task:
        id = "task-1"
        workspace_id = "ws-1"
        board_widget_id = "board-1"
        column_id = "col-1"
        current_state_id = "col-1"
        workflow_id = "board-1"
        title = "Ship it"
        description = "<p>done</p>"
        due_date = None
        tags = [{"id": "tag-1", "label": "Urgente", "color": "#ef4444"}]
        position = 1000
        created_at = datetime(2026, 3, 22, 10, 0, 0)
        updated_at = datetime(2026, 3, 22, 10, 5, 0)

    serialized = serialize_kanban_task(_Task())

    assert serialized["id"] == "task-1"
    assert serialized["workflow_id"] == "board-1"
    assert serialized["current_state_id"] == "col-1"
    assert serialized["created_at"] == "2026-03-22T10:00:00"
    assert serialized["updated_at"] == "2026-03-22T10:05:00"
