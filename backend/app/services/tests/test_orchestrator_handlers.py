from datetime import datetime, timedelta

import pytest

from app.core.clock import utcnow
from app.db.models import Widget
from app.features.orchestrator.errors import SemanticValidationError
from app.features.orchestrator.handlers import (
    OrchestratorExecutionContext,
    execute_tool,
    serialize_kanban_task,
)
from app.features.orchestrator.support import create_default_clock_config
from app.schemas.tools import (
    ConfigureChecklistTool,
    ConfigureClockTool,
    ConfigureKanbanTool,
    ConfigureTrackerTool,
    ConfigureWorkflowBuilderTool,
    ControlClockTool,
    CreateWidgetTool,
    ManageCalendarEventTool,
    ManageChecklistItemTool,
    ManageInitiativeTool,
    ManageKanbanColumnTool,
    ManageTaskScheduleBlockTool,
    ManageTaskTimeTool,
    ManageTaskTool,
    ManageTaskTypeTool,
    ManageWorkflowStateTool,
    ManageWorkflowTool,
    UpdateNoteContentTool,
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

    async def get(self, _model, _instance_id):
        return None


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
        user_timezone="Europe/Madrid",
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
        column_id="todo",
        due_date="2026-03-25",
        initiative_id="initiative-1",
        estimate_minutes=45,
    )
    captured_kwargs = {}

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
        captured_kwargs.update(_kwargs)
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

    assert captured_kwargs["column_id"] == "todo"
    assert captured_kwargs["due_date"].isoformat() == "2026-03-25"
    assert captured_kwargs["initiative_id"] == "initiative-1"
    assert captured_kwargs["estimate_minutes"] == 45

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
async def test_execute_tool_handles_calendar_event_create_with_safe_default_duration(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="calendar-1",
        workspace_id="ws-1",
        type="calendar",
        name="Calendar",
        config={"view": "week"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageCalendarEventTool(
        tool_name="ManageCalendarEventTool",
        action="create",
        widget_id="calendar-1",
        title="Daily sync",
        starts_at="2026-04-24T09:00:00",
    )
    captured_kwargs = {}

    class _Event:
        id = "event-1"
        workspace_id = "ws-1"
        title = "Daily sync"
        description = ""
        starts_at = datetime(2026, 4, 24, 9, 0, 0)
        ends_at = datetime(2026, 4, 24, 10, 0, 0)
        all_day = False
        timezone = "UTC"
        color = None
        location = None
        status = "confirmed"
        created_at = datetime(2026, 4, 23, 10, 0, 0)
        updated_at = datetime(2026, 4, 23, 10, 0, 0)

    async def _fake_create_event(_session, _workspace_id, **kwargs):
        captured_kwargs.update(kwargs)
        return _Event()

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.create_event", _fake_create_event)

    mutations = await execute_tool(tool, context)

    assert captured_kwargs["starts_at"] == datetime(2026, 4, 24, 9, 0, 0)
    assert captured_kwargs["ends_at"] == datetime(2026, 4, 24, 10, 0, 0)
    assert captured_kwargs["timezone"] == "Europe/Madrid"
    assert mutations[0]["operation"] == "CALENDAR_EVENT_CREATED"


@pytest.mark.asyncio
async def test_execute_tool_converts_aware_calendar_datetime_to_user_local_time(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="calendar-1",
        workspace_id="ws-1",
        type="calendar",
        name="Calendar",
        config={"view": "week"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageCalendarEventTool(
        tool_name="ManageCalendarEventTool",
        action="create",
        widget_id="calendar-1",
        title="Client call",
        starts_at="2026-04-24T08:00:00Z",
        ends_at="2026-04-24T09:00:00Z",
    )
    captured_kwargs = {}

    class _Event:
        id = "event-1"
        workspace_id = "ws-1"
        title = "Client call"
        description = ""
        starts_at = datetime(2026, 4, 24, 10, 0, 0)
        ends_at = datetime(2026, 4, 24, 11, 0, 0)
        all_day = False
        timezone = "Europe/Madrid"
        color = None
        location = None
        status = "confirmed"
        created_at = datetime(2026, 4, 23, 10, 0, 0)
        updated_at = datetime(2026, 4, 23, 10, 0, 0)

    async def _fake_create_event(_session, _workspace_id, **kwargs):
        captured_kwargs.update(kwargs)
        return _Event()

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.create_event", _fake_create_event)

    mutations = await execute_tool(tool, context)

    assert captured_kwargs["starts_at"] == datetime(2026, 4, 24, 10, 0, 0)
    assert captured_kwargs["ends_at"] == datetime(2026, 4, 24, 11, 0, 0)
    assert captured_kwargs["timezone"] == "Europe/Madrid"
    assert mutations[0]["operation"] == "CALENDAR_EVENT_CREATED"


@pytest.mark.asyncio
async def test_execute_tool_handles_schedule_block_create_with_ai_defaults(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="calendar-1",
        workspace_id="ws-1",
        type="calendar",
        name="Calendar",
        config={"view": "week"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageTaskScheduleBlockTool(
        tool_name="ManageTaskScheduleBlockTool",
        action="create",
        widget_id="calendar-1",
        task_id="task-1",
        starts_at="2026-04-24T09:00:00",
    )
    captured_kwargs = {}

    class _Block:
        id = "block-1"
        workspace_id = "ws-1"
        task_id = "task-1"
        starts_at = datetime(2026, 4, 24, 9, 0, 0)
        ends_at = datetime(2026, 4, 24, 10, 0, 0)
        all_day = False
        status = "planned"
        source = "ai"
        created_at = datetime(2026, 4, 23, 10, 0, 0)
        updated_at = datetime(2026, 4, 23, 10, 0, 0)

    async def _fake_create_schedule_block(_session, _workspace_id, _task_id, **kwargs):
        captured_kwargs.update(kwargs)
        return _Block()

    async def _fake_serialize_schedule_block(_session, block):
        return {
            "id": block.id,
            "workspace_id": block.workspace_id,
            "task_id": block.task_id,
            "task_title": "Task",
            "initiative_id": None,
            "starts_at": block.starts_at.isoformat(),
            "ends_at": block.ends_at.isoformat(),
            "all_day": block.all_day,
            "status": block.status,
            "source": block.source,
            "created_at": block.created_at.isoformat(),
            "updated_at": block.updated_at.isoformat(),
        }

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.create_schedule_block", _fake_create_schedule_block)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.serialize_schedule_block", _fake_serialize_schedule_block)

    mutations = await execute_tool(tool, context)

    assert captured_kwargs["starts_at"] == datetime(2026, 4, 24, 9, 0, 0)
    assert captured_kwargs["ends_at"] == datetime(2026, 4, 24, 10, 0, 0)
    assert captured_kwargs["status"] == "planned"
    assert captured_kwargs["source"] == "ai"
    assert mutations == [
        {
            "operation": "TASK_SCHEDULE_BLOCK_SYNCED",
            "widget_id": "calendar-1",
            "patch": {
                "block": {
                    "id": "block-1",
                    "workspace_id": "ws-1",
                    "task_id": "task-1",
                    "task_title": "Task",
                    "initiative_id": None,
                    "starts_at": "2026-04-24T09:00:00",
                    "ends_at": "2026-04-24T10:00:00",
                    "all_day": False,
                    "status": "planned",
                    "source": "ai",
                    "created_at": "2026-04-23T10:00:00",
                    "updated_at": "2026-04-23T10:00:00",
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

    async def _fake_get_task_for_workspace(_session, _workspace_id, _task_id):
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
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.get_task_for_workspace", _fake_get_task_for_workspace)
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
async def test_execute_tool_handles_clock_mode_and_settings_update():
    session = _FakeSession()
    widget = Widget(
        id="clock-1",
        workspace_id="ws-1",
        type="clock",
        name="Clock",
        config={
            "version": 1,
            "mode": "current_time",
            "countdownDurationMs": 300000,
            "countdownTargetAt": None,
            "countdownRunning": False,
            "stopwatchElapsedMs": 0,
            "stopwatchStartedAt": None,
            "stopwatchRunning": False,
            "pomodoroFocusMinutes": 25,
            "pomodoroBreakMinutes": 5,
            "pomodoroPhase": "focus",
            "pomodoroTargetAt": None,
            "pomodoroRunning": False,
            "pomodoroCompletedCycles": 0,
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ConfigureClockTool(
        tool_name="ConfigureClockTool",
        widget_id="clock-1",
        mode="pomodoro",
        pomodoro_focus_minutes=50,
        pomodoro_break_minutes=10,
    )

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "UPDATE"
    assert mutations[0]["patch"]["config"]["mode"] == "pomodoro"
    assert mutations[0]["patch"]["config"]["pomodoroFocusMinutes"] == 50
    assert mutations[0]["patch"]["config"]["pomodoroBreakMinutes"] == 10
    assert mutations[0]["patch"]["config"]["pomodoroRunning"] is False
    assert mutations[0]["patch"]["config"]["pomodoroPhase"] == "focus"


@pytest.mark.asyncio
async def test_execute_tool_handles_clock_control_after_mode_change():
    session = _FakeSession()
    widget = Widget(
        id="clock-1",
        workspace_id="ws-1",
        type="clock",
        name="Clock",
        config={
            "version": 1,
            "mode": "countdown",
            "countdownDurationMs": 900000,
            "countdownTargetAt": None,
            "countdownRunning": False,
            "stopwatchElapsedMs": 0,
            "stopwatchStartedAt": None,
            "stopwatchRunning": False,
            "pomodoroFocusMinutes": 25,
            "pomodoroBreakMinutes": 5,
            "pomodoroPhase": "focus",
            "pomodoroTargetAt": None,
            "pomodoroRunning": False,
            "pomodoroCompletedCycles": 0,
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ControlClockTool(
        tool_name="ControlClockTool",
        widget_id="clock-1",
        action="start",
    )

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "UPDATE"
    assert mutations[0]["patch"]["config"]["countdownRunning"] is True
    assert mutations[0]["patch"]["config"]["countdownTargetAt"] is not None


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


@pytest.mark.asyncio
async def test_execute_tool_blocks_kanban_column_changes_for_workflow_linked_board():
    session = _FakeSession()
    widget = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Work Club",
        config={
            "workflowId": "wf-closed",
            "columnOrder": ["todo"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"},
            },
            "tagCatalog": [],
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageKanbanColumnTool(
        tool_name="ManageKanbanColumnTool",
        widget_id="board-1",
        action="update",
        column_id="todo",
        title="Backlog",
    )

    with pytest.raises(SemanticValidationError) as exc:
        await execute_tool(tool, context)

    assert "linked to a workflow" in str(exc.value)
    assert "Workflow Builder" in str(exc.value)


@pytest.mark.asyncio
async def test_execute_tool_reorders_kanban_columns_for_simple_board(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "columnOrder": ["todo", "doing", "done"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"},
                "doing": {"id": "doing", "title": "Doing", "color": "#0ea5e9", "kind": "active"},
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
        action="reorder",
        column_id="done",
        position=1,
    )

    async def _noop_sync_board_workflow(_session, _widget, commit=False):
        return _widget.config

    monkeypatch.setattr("app.features.orchestrator.handlers.kanban_service.sync_board_workflow", _noop_sync_board_workflow)

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "UPDATE"
    assert widget.config["columnOrder"] == ["todo", "done", "doing"]


@pytest.mark.asyncio
async def test_execute_tool_configures_kanban_filters_for_reusable_workflow_board(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "completionMode": "workflow_terminal",
            "taskTypeIds": ["type-1"],
            "columnOrder": ["todo"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"},
            },
            "tagCatalog": [],
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ConfigureKanbanTool(
        tool_name="ConfigureKanbanTool",
        widget_id="board-1",
        task_type_ids=[],
    )

    async def _noop_sync_board_workflow(_session, _widget, commit=False):
        return _widget.config

    monkeypatch.setattr("app.features.orchestrator.handlers.kanban_service.sync_board_workflow", _noop_sync_board_workflow)

    mutations = await execute_tool(tool, context)

    assert mutations[0]["patch"]["config"]["taskTypeIds"] == []


@pytest.mark.asyncio
async def test_execute_tool_rejects_completion_mode_change_for_reusable_workflow_board():
    session = _FakeSession()
    widget = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "completionMode": "workflow_terminal",
            "taskTypeIds": [],
            "columnOrder": ["todo"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"},
            },
            "tagCatalog": [],
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ConfigureKanbanTool(
        tool_name="ConfigureKanbanTool",
        widget_id="board-1",
        completion_mode="manual",
    )

    with pytest.raises(SemanticValidationError) as exc:
        await execute_tool(tool, context)

    assert "Workflow Builder" in str(exc.value)


@pytest.mark.asyncio
async def test_execute_tool_handles_initiative_create_with_task_links(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="epics-1",
        workspace_id="ws-1",
        type="epic_overview",
        name="Epics",
        config={"version": 1, "showCompleted": True},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageInitiativeTool(
        tool_name="ManageInitiativeTool",
        action="create",
        widget_id="epics-1",
        title="Launch v2",
        description="## Goal\nShip the release",
        target_date="2026-04-01",
        task_ids_to_link=["task-1", "task-2"],
    )

    class _Initiative:
        id = "initiative-1"
        workspace_id = "ws-1"

    class _Task:
        def __init__(self, task_id: str):
            self.id = task_id
            self.workspace_id = "ws-1"
            self.board_widget_id = "board-1"
            self.column_id = "todo"
            self.current_state_id = "todo"
            self.workflow_id = "board-1"
            self.task_type_id = None
            self.initiative_id = "initiative-1"
            self.title = f"Task {task_id}"
            self.description = ""
            self.completed = False
            self.due_date = None
            self.tags = []
            self.estimate_minutes = None
            self.tracked_minutes = 0
            self.position = 1000
            self.created_at = datetime(2026, 3, 22, 10, 0, 0)
            self.updated_at = datetime(2026, 3, 22, 10, 5, 0)

    async def _fake_get_task_for_workspace(_session, _workspace_id, task_id):
        return object()

    async def _fake_create_initiative(*_args, **_kwargs):
        return _Initiative()

    async def _fake_serialize_initiative(_session, initiative):
        return {"id": initiative.id, "workspace_id": initiative.workspace_id, "title": "Launch v2"}

    async def _fake_update_task(_session, task_id, **_kwargs):
        return _Task(task_id)

    async def _fake_serialize_task(_session, task):
        return {"id": task.id, "workspace_id": task.workspace_id, "initiative_id": task.initiative_id}

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.get_task_for_workspace", _fake_get_task_for_workspace)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.create_initiative", _fake_create_initiative)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.serialize_initiative", _fake_serialize_initiative)
    monkeypatch.setattr("app.features.orchestrator.handlers.task_service.update_task", _fake_update_task)
    monkeypatch.setattr("app.features.orchestrator.handlers.serialize_kanban_task_for_client", _fake_serialize_task)

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "INITIATIVE_CREATED"
    assert mutations[0]["patch"]["initiative"]["id"] == "initiative-1"
    assert [mutation["operation"] for mutation in mutations[1:]] == ["KANBAN_TASK_UPDATED", "KANBAN_TASK_UPDATED"]
    assert mutations[1]["patch"]["task"]["initiative_id"] == "initiative-1"


@pytest.mark.asyncio
async def test_execute_tool_handles_initiative_delete_and_unlinks_tasks(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="epics-1",
        workspace_id="ws-1",
        type="epic_overview",
        name="Epics",
        config={"version": 1, "showCompleted": True},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageInitiativeTool(
        tool_name="ManageInitiativeTool",
        action="delete",
        widget_id="epics-1",
        initiative_id="initiative-1",
    )

    class _Initiative:
        id = "initiative-1"
        workspace_id = "ws-1"

    class _Task:
        def __init__(self, task_id: str, initiative_id):
            self.id = task_id
            self.workspace_id = "ws-1"
            self.board_widget_id = "board-1"
            self.column_id = "todo"
            self.current_state_id = "todo"
            self.workflow_id = "board-1"
            self.task_type_id = None
            self.initiative_id = initiative_id
            self.title = f"Task {task_id}"
            self.description = ""
            self.completed = False
            self.due_date = None
            self.tags = []
            self.estimate_minutes = None
            self.tracked_minutes = 0
            self.position = 1000
            self.created_at = datetime(2026, 3, 22, 10, 0, 0)
            self.updated_at = datetime(2026, 3, 22, 10, 5, 0)

    linked_task = _Task("task-1", "initiative-1")
    untouched_task = _Task("task-2", None)

    async def _fake_get_initiative_or_raise(_session, _initiative_id):
        return _Initiative()

    async def _fake_list_workspace_tasks(_session, _workspace_id):
        return [linked_task, untouched_task]

    async def _fake_delete_initiative(_session, _initiative_id):
        linked_task.initiative_id = None
        return None

    async def _fake_serialize_task(_session, task):
        return {"id": task.id, "workspace_id": task.workspace_id, "initiative_id": task.initiative_id}

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.get_initiative_or_raise", _fake_get_initiative_or_raise)
    monkeypatch.setattr("app.features.orchestrator.handlers.task_service.list_workspace_tasks", _fake_list_workspace_tasks)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.delete_initiative", _fake_delete_initiative)
    monkeypatch.setattr("app.features.orchestrator.handlers.serialize_kanban_task_for_client", _fake_serialize_task)

    mutations = await execute_tool(tool, context)

    assert mutations[0] == {
        "operation": "INITIATIVE_DELETED",
        "widget_id": "epics-1",
        "patch": {"initiative_id": "initiative-1"},
    }
    assert mutations[1]["operation"] == "KANBAN_TASK_UPDATED"
    assert mutations[1]["patch"]["task"]["initiative_id"] is None


@pytest.mark.asyncio
async def test_execute_tool_configures_workflow_builder_selection():
    session = _FakeSession()
    widget = Widget(
        id="wf-builder-1",
        workspace_id="ws-1",
        type="workflow_builder",
        name="Workflow Builder",
        config={"version": 1, "selectedWorkflowId": None},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ConfigureWorkflowBuilderTool(
        tool_name="ConfigureWorkflowBuilderTool",
        widget_id="wf-builder-1",
        clear_selected_workflow=True,
    )

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "UPDATE",
            "widget_id": "wf-builder-1",
            "patch": {"config": {"version": 1, "selectedWorkflowId": None}},
        }
    ]


@pytest.mark.asyncio
async def test_execute_tool_handles_workflow_create(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="wf-builder-1",
        workspace_id="ws-1",
        type="workflow_builder",
        name="Workflow Builder",
        config={"version": 1, "selectedWorkflowId": None},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageWorkflowTool(
        tool_name="ManageWorkflowTool",
        widget_id="wf-builder-1",
        action="create",
        name="Release Flow",
    )

    class _Workflow:
        id = "wf-1"
        workspace_id = "ws-1"

    async def _fake_create_workflow(_session, _workspace_id, *, name):
        assert name == "Release Flow"
        return _Workflow()

    async def _fake_serialize_workflow(_session, workflow):
        return {"id": workflow.id, "workspace_id": workflow.workspace_id, "name": "Release Flow"}

    monkeypatch.setattr("app.features.orchestrator.handlers.workflow_service.create_workflow", _fake_create_workflow)
    monkeypatch.setattr("app.features.orchestrator.handlers.workflow_service.serialize_workflow", _fake_serialize_workflow)

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "WORKFLOW_UPSERT"
    assert mutations[0]["patch"]["workflow"]["id"] == "wf-1"
    assert mutations[1]["operation"] == "UPDATE"
    assert mutations[1]["patch"]["config"]["selectedWorkflowId"] == "wf-1"


@pytest.mark.asyncio
async def test_execute_tool_handles_workflow_state_create(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="wf-builder-1",
        workspace_id="ws-1",
        type="workflow_builder",
        name="Workflow Builder",
        config={"version": 1, "selectedWorkflowId": "wf-1"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageWorkflowStateTool(
        tool_name="ManageWorkflowStateTool",
        widget_id="wf-builder-1",
        action="create",
        name="Review",
        category="active",
        color="#f59e0b",
    )

    class _Workflow:
        id = "wf-1"
        workspace_id = "ws-1"

    async def _fake_list_workflows(_session, _workspace_id):
        return [_Workflow()]

    async def _fake_get_workflow_or_raise(_session, workflow_id):
        assert workflow_id == "wf-1"
        workflow = _Workflow()
        workflow.name = "Release Flow"
        return workflow

    async def _fake_create_state(_session, workflow_id, *, state_id, name, color, position, category):
        assert workflow_id == "wf-1"
        assert state_id is None
        assert name == "Review"
        assert color == "#f59e0b"
        assert category == "active"
        return _Workflow()

    async def _fake_serialize_workflow(_session, workflow):
        return {"id": workflow.id, "workspace_id": workflow.workspace_id, "name": "Release Flow"}

    monkeypatch.setattr("app.features.orchestrator.handlers.workflow_service.list_workspace_workflows", _fake_list_workflows)
    monkeypatch.setattr("app.features.orchestrator.handlers.workflow_service.get_workflow_or_raise", _fake_get_workflow_or_raise)
    monkeypatch.setattr("app.features.orchestrator.handlers.workflow_service.create_workflow_state", _fake_create_state)
    monkeypatch.setattr("app.features.orchestrator.handlers.workflow_service.serialize_workflow", _fake_serialize_workflow)

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "WORKFLOW_UPSERT",
            "widget_id": "wf-builder-1",
            "patch": {"workflow": {"id": "wf-1", "workspace_id": "ws-1", "name": "Release Flow"}},
        }
    ]


@pytest.mark.asyncio
async def test_execute_tool_handles_task_type_create(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="wf-builder-1",
        workspace_id="ws-1",
        type="workflow_builder",
        name="Workflow Builder",
        config={"version": 1, "selectedWorkflowId": "wf-1"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageTaskTypeTool(
        tool_name="ManageTaskTypeTool",
        widget_id="wf-builder-1",
        action="create",
        name="Bug",
        icon="bug",
        color="#ef4444",
        default_workflow_id="wf-1",
    )

    class _TaskType:
        id = "type-1"
        workspace_id = "ws-1"
        name = "Bug"
        icon = "bug"
        color = "#ef4444"
        default_workflow_id = "wf-1"
        created_at = datetime(2026, 3, 22, 10, 0, 0)
        updated_at = datetime(2026, 3, 22, 10, 5, 0)

    async def _fake_create_task_type(_session, _workspace_id, *, name, icon, color, default_workflow_id):
        assert name == "Bug"
        assert icon == "bug"
        assert color == "#ef4444"
        assert default_workflow_id == "wf-1"
        return _TaskType()

    monkeypatch.setattr("app.features.orchestrator.handlers.task_type_service.create_task_type", _fake_create_task_type)

    mutations = await execute_tool(tool, context)

    assert mutations[0]["operation"] == "TASK_TYPE_UPSERT"
    assert mutations[0]["patch"]["task_type"]["id"] == "type-1"


@pytest.mark.asyncio
async def test_execute_tool_configures_tracker_selected_task(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="tracker-1",
        workspace_id="ws-1",
        type="tracker",
        name="Tracker",
        config={"version": 1, "selectedTaskId": None},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ConfigureTrackerTool(
        tool_name="ConfigureTrackerTool",
        widget_id="tracker-1",
        task_id="task-1",
    )

    class _Task:
        id = "task-1"

    async def _fake_get_task_for_workspace(_session, _workspace_id, task_id):
        assert task_id == "task-1"
        return _Task()

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.get_task_for_workspace", _fake_get_task_for_workspace)

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "UPDATE",
            "widget_id": "tracker-1",
            "patch": {"config": {"version": 1, "selectedTaskId": "task-1"}},
        }
    ]


@pytest.mark.asyncio
async def test_execute_tool_handles_tracker_play_with_selected_task(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="tracker-1",
        workspace_id="ws-1",
        type="tracker",
        name="Tracker",
        config={"version": 1, "selectedTaskId": "task-1"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageTaskTimeTool(
        tool_name="ManageTaskTimeTool",
        widget_id="tracker-1",
        action="play",
    )

    class _Entry:
        id = "entry-1"
        task_id = "task-1"

    captured = {}

    async def _fake_create_time_entry(_session, _workspace_id, task_id, **kwargs):
        captured["task_id"] = task_id
        captured["source"] = kwargs["source"]
        return _Entry()

    async def _fake_serialize_time_entry(_session, entry):
        return {"id": entry.id, "task_id": entry.task_id}

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.create_time_entry", _fake_create_time_entry)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.serialize_time_entry", _fake_serialize_time_entry)

    mutations = await execute_tool(tool, context)

    assert captured["task_id"] == "task-1"
    assert captured["source"] == "tracker"
    assert mutations == [
        {
            "operation": "TIME_ENTRY_SYNCED",
            "widget_id": "tracker-1",
            "patch": {
                "entry": {"id": "entry-1", "task_id": "task-1"},
                "active_time_entry": {"id": "entry-1", "task_id": "task-1"},
            },
        }
    ]


@pytest.mark.asyncio
async def test_execute_tool_handles_tracker_pause(monkeypatch: pytest.MonkeyPatch):
    session = _FakeSession()
    widget = Widget(
        id="tracker-1",
        workspace_id="ws-1",
        type="tracker",
        name="Tracker",
        config={"version": 1, "selectedTaskId": "task-1"},
        layout={},
    )
    context = _build_context(session, widgets=[widget])
    tool = ManageTaskTimeTool(
        tool_name="ManageTaskTimeTool",
        widget_id="tracker-1",
        action="pause",
    )

    class _Entry:
        id = "entry-1"
        task_id = "task-1"

    async def _fake_get_active_time_entry(_session, _workspace_id):
        return _Entry()

    async def _fake_update_time_entry(_session, entry_id, **kwargs):
        assert entry_id == "entry-1"
        assert kwargs["ended_at_provided"] is True
        return _Entry()

    async def _fake_serialize_time_entry(_session, entry):
        return {"id": entry.id, "task_id": entry.task_id}

    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.get_active_time_entry_for_workspace", _fake_get_active_time_entry)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.update_time_entry", _fake_update_time_entry)
    monkeypatch.setattr("app.features.orchestrator.handlers.temporal_service.serialize_time_entry", _fake_serialize_time_entry)

    mutations = await execute_tool(tool, context)

    assert mutations == [
        {
            "operation": "TIME_ENTRY_SYNCED",
            "widget_id": "tracker-1",
            "patch": {
                "entry": {"id": "entry-1", "task_id": "task-1"},
                "active_time_entry": None,
            },
        }
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("mode", "duration_ms"),
    [("countdown", 900000), ("pomodoro", 1500000)],
)
async def test_clock_pause_and_reset_keep_configured_duration(mode, duration_ms):
    session = _FakeSession()
    widget = Widget(
        id="clock-1",
        workspace_id="ws-1",
        type="clock",
        name="Clock",
        config={
            **create_default_clock_config(),
            "mode": mode,
            "countdownDurationMs": 900000,
            f"{mode}Running": True,
            f"{mode}TargetAt": (utcnow() + timedelta(minutes=2)).isoformat() + "Z",
        },
        layout={},
    )
    context = _build_context(session, widgets=[widget])

    async def control(action):
        tool = ControlClockTool(tool_name="ControlClockTool", widget_id="clock-1", action=action)
        await execute_tool(tool, context)
        return widget.config

    paused = await control("pause")
    assert 110_000 < paused[f"{mode}RemainingMs"] <= 120_000
    assert paused["countdownDurationMs"] == 900000

    resumed = await control("start")
    assert resumed[f"{mode}TargetAt"].endswith("Z")
    target = datetime.fromisoformat(resumed[f"{mode}TargetAt"].removesuffix("Z"))
    assert 100 < (target - utcnow()).total_seconds() <= 120

    reset = await control("reset")
    assert reset[f"{mode}RemainingMs"] is None
    restarted = await control("start")
    target = datetime.fromisoformat(restarted[f"{mode}TargetAt"].removesuffix("Z"))
    assert abs((target - utcnow()).total_seconds() * 1000 - duration_ms) < 5000
