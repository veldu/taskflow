from datetime import datetime

import pytest

from app.db.models import Widget
from app.schemas.tools import (
    ConfigureChecklistTool,
    CreateWidgetTool,
    ManageChecklistItemTool,
    ManageKanbanColumnTool,
    ManageTaskTool,
    UpdateNoteContentTool,
)
from app.features.orchestrator.handlers import (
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
    tool = CreateWidgetTool(
        tool_name="CreateWidgetTool",
        widget_type="notes",
        widget_name="Daily Notes",
        initial_content="<p>hola</p>",
    )

    mutations = await execute_tool(tool, context)

    assert len(mutations) == 1
    assert mutations[0]["operation"] == "CREATE"
    assert mutations[0]["patch"]["title"] == "Daily Notes"
    assert mutations[0]["patch"]["layout"] == {"x": 325.0, "y": 190.0, "w": 550, "h": 620, "zIndex": 100}
    assert session.commits == 1
    assert len(session.added) == 1


@pytest.mark.asyncio
async def test_execute_tool_handles_kanban_create_with_initial_columns(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    context = _build_context(session)
    tool = CreateWidgetTool(
        tool_name="CreateWidgetTool",
        widget_type="kanban",
        widget_name="Sprint Board",
        initial_columns=["Todo", "Doing", "Done"],
    )

    async def _fake_sync_board_workflow(_session, widget, *, commit: bool = False):
        return widget.config

    monkeypatch.setattr("app.features.orchestrator.handlers.kanban_service.sync_board_workflow", _fake_sync_board_workflow)

    mutations = await execute_tool(tool, context)

    assert len(mutations) == 1
    assert mutations[0]["operation"] == "CREATE"
    assert session.commits == 1
    assert len(session.added) == 1

    created_widget = session.added[0]
    assert created_widget.type == "kanban"
    assert created_widget.name == "Sprint Board"
    assert [created_widget.config["columns"][column_id]["title"] for column_id in created_widget.config["columnOrder"]] == [
        "Todo",
        "Doing",
        "Done",
    ]
    assert [created_widget.config["columns"][column_id]["kind"] for column_id in created_widget.config["columnOrder"]] == [
        "pending",
        "active",
        "pending",
    ]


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
        completed = True
        due_date = None
        tags = [{"id": "tag-1", "label": "Urgente", "color": "#ef4444"}]
        estimate_minutes = 30
        tracked_minutes = 15
        position = 1000
        created_at = datetime(2026, 3, 22, 10, 0, 0)
        updated_at = datetime(2026, 3, 22, 10, 5, 0)

    serialized = serialize_kanban_task(_Task())

    assert serialized["id"] == "task-1"
    assert serialized["board_widget_id"] == "board-1"
    assert serialized["column_id"] == "col-1"
    assert serialized["workflow_id"] == "board-1"
    assert serialized["current_state_id"] == "col-1"
    assert serialized["completed"] is True
    assert serialized["estimate_minutes"] == 30
    assert serialized["tracked_minutes"] == 15
    assert serialized["workflow"]["id"] == "board-1"
    assert serialized["workflow"]["column_order"] == ["col-1"]
    assert serialized["created_at"] == "2026-03-22T10:00:00"
    assert serialized["updated_at"] == "2026-03-22T10:05:00"


@pytest.mark.asyncio
async def test_execute_tool_handles_kanban_task_create_with_canonical_task_payload(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "columnOrder": ["todo"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#94a3b8", "kind": "pending"},
            },
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageTaskTool(
        tool_name="ManageTaskTool",
        action="create",
        widget_id="board-1",
        title="Ship it",
    )

    class _Task:
        id = "task-1"
        workspace_id = "ws-1"
        board_widget_id = "board-1"
        column_id = "todo"
        current_state_id = "todo"
        workflow_id = "board-1"
        task_type_id = None
        initiative_id = None
        title = "Ship it"
        description = "<p>done</p>"
        completed = False
        due_date = None
        tags = []
        estimate_minutes = None
        tracked_minutes = 0
        position = 1000
        created_at = datetime(2026, 3, 22, 10, 0, 0)
        updated_at = datetime(2026, 3, 22, 10, 5, 0)

    async def _fake_create_task(**_kwargs):
        return _Task()

    async def _fake_allowed_transition_state_ids(_session, _workflow_id, _state_id):
        return ["todo", "done"]

    async def _fake_get_workflow_presentation(_session, _workspace_id, _workflow_id):
        return {
            "id": "board-1",
            "column_order": ["todo", "done"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#94a3b8", "kind": "pending"},
                "done": {"id": "done", "title": "Done", "color": "#22c55e", "kind": "done"},
            },
            "completion_mode": "workflow_terminal",
        }

    monkeypatch.setattr("app.features.orchestrator.handlers.kanban_service.create_task", _fake_create_task)
    monkeypatch.setattr(
        "app.features.orchestrator.handlers.kanban_service.list_allowed_transition_state_ids",
        _fake_allowed_transition_state_ids,
    )
    monkeypatch.setattr(
        "app.features.orchestrator.handlers.kanban_service.get_workflow_presentation",
        _fake_get_workflow_presentation,
    )
    monkeypatch.setattr(
        "app.features.orchestrator.handlers.kanban_service.resolve_task_completed_value",
        lambda _task, workflow: workflow["completion_mode"] == "workflow_terminal",
    )

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "KANBAN_TASK_CREATED",
            "widget_id": "board-1",
            "patch": {
                "task": {
                    "id": "task-1",
                    "workspace_id": "ws-1",
                    "board_widget_id": "board-1",
                    "column_id": "todo",
                    "current_state_id": "todo",
                    "workflow_id": "board-1",
                    "task_type_id": None,
                    "initiative_id": None,
                    "allowed_transition_state_ids": ["todo", "done"],
                    "title": "Ship it",
                    "description": "<p>done</p>",
                    "completed": True,
                    "due_date": None,
                    "tags": [],
                    "estimate_minutes": None,
                    "tracked_minutes": 0,
                    "workflow": {
                        "id": "board-1",
                        "column_order": ["todo", "done"],
                        "columns": {
                            "todo": {"id": "todo", "title": "Todo", "color": "#94a3b8", "kind": "pending"},
                            "done": {"id": "done", "title": "Done", "color": "#22c55e", "kind": "done"},
                        },
                        "completion_mode": "workflow_terminal",
                    },
                    "position": 1000,
                    "created_at": "2026-03-22T10:00:00",
                    "updated_at": "2026-03-22T10:05:00",
                },
            },
        }
    ]


@pytest.mark.asyncio
async def test_execute_tool_handles_task_completion_update(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="tasks-1",
        workspace_id="ws-1",
        type="task_list",
        name="Tasks",
        config={"filters": {}},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageTaskTool(
        tool_name="ManageTaskTool",
        action="update",
        widget_id="tasks-1",
        task_id="task-1",
        completed=True,
    )
    captured_kwargs = {}

    class _Task:
        id = "task-1"
        workspace_id = "ws-1"
        board_widget_id = None
        column_id = "state-1"
        current_state_id = "state-1"
        workflow_id = "workflow-1"
        task_type_id = None
        initiative_id = None
        title = "Ship it"
        description = ""
        completed = True
        due_date = None
        tags = []
        estimate_minutes = None
        tracked_minutes = 0
        position = 1000
        created_at = datetime(2026, 3, 22, 10, 0, 0)
        updated_at = datetime(2026, 3, 22, 10, 5, 0)

    async def _fake_update_task(_session, _task_id, **kwargs):
        captured_kwargs.update(kwargs)
        return _Task()

    async def _fake_allowed_transition_state_ids(_session, _workflow_id, _state_id):
        return []

    async def _fake_get_workflow_presentation(_session, _workspace_id, _workflow_id):
        return {
            "id": "workflow-1",
            "column_order": ["state-1"],
            "columns": {
                "state-1": {"id": "state-1", "title": "Todo", "color": "#94a3b8", "kind": "pending"},
            },
            "completion_mode": "manual",
        }

    monkeypatch.setattr("app.features.orchestrator.handlers.task_service.update_task", _fake_update_task)
    monkeypatch.setattr(
        "app.features.orchestrator.handlers.kanban_service.list_allowed_transition_state_ids",
        _fake_allowed_transition_state_ids,
    )
    monkeypatch.setattr(
        "app.features.orchestrator.handlers.kanban_service.get_workflow_presentation",
        _fake_get_workflow_presentation,
    )

    mutations = await execute_tool(tool, context)

    assert captured_kwargs["completed"] is True
    assert mutations[0]["operation"] == "KANBAN_TASK_UPDATED"
    assert mutations[0]["widget_id"] == "tasks-1"
    assert mutations[0]["patch"]["task"]["completed"] is True


@pytest.mark.asyncio
async def test_execute_tool_handles_checklist_item_create():
    session = _FakeSession()
    widget = Widget(
        id="check-1",
        workspace_id="ws-1",
        type="checklist",
        name="Checklist",
        config={"version": 1, "items": [], "showTodayTasks": False},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageChecklistItemTool(
        tool_name="ManageChecklistItemTool",
        widget_id="check-1",
        action="create",
        label="Ship docs",
    )

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "UPDATE"
    assert mutations[0]["patch"]["config"]["items"][0]["label"] == "Ship docs"
    assert mutations[0]["patch"]["config"]["showTodayTasks"] is False


@pytest.mark.asyncio
async def test_execute_tool_handles_checklist_config_toggle():
    session = _FakeSession()
    widget = Widget(
        id="check-1",
        workspace_id="ws-1",
        type="checklist",
        name="Checklist",
        config={"version": 1, "items": [], "showTodayTasks": False},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ConfigureChecklistTool(
        tool_name="ConfigureChecklistTool",
        widget_id="check-1",
        show_today_tasks=True,
    )

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "UPDATE",
            "widget_id": "check-1",
            "patch": {
                "config": {"version": 1, "items": [], "showTodayTasks": True},
            },
        }
    ]


@pytest.mark.asyncio
async def test_execute_tool_handles_kanban_column_create_at_requested_position(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "columnOrder": ["todo", "done"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"},
                "done": {"id": "done", "title": "Done", "color": "#22c55e", "kind": "done"},
            },
            "tagCatalog": [],
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageKanbanColumnTool(
        tool_name="ManageKanbanColumnTool",
        widget_id="board-1",
        action="create",
        title="In Review",
        position=1,
    )

    async def _noop_sync_board_workflow(_session, _widget, commit=False):
        return _widget.config

    monkeypatch.setattr("app.features.orchestrator.handlers.kanban_service.sync_board_workflow", _noop_sync_board_workflow)

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "UPDATE"
    assert widget.config["columnOrder"][0] == "todo"
    assert widget.config["columnOrder"][2] == "done"
    inserted_column_id = widget.config["columnOrder"][1]
    assert widget.config["columns"][inserted_column_id]["title"] == "In Review"
