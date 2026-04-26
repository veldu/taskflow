import pytest

from app.db.models import Workspace
from app.schemas.workspace_creation import (
    WorkspaceCreationBlueprint,
    WorkspaceCreationKanbanColumn,
    WorkspaceCreationKanbanModule,
    WorkspaceCreationKanbanPayload,
    WorkspaceCreationTaskListFilters,
    WorkspaceCreationTaskListModule,
    WorkspaceCreationTaskListPayload,
    WorkspaceCreationTrackerModule,
    WorkspaceCreationTrackerPayload,
)
from app.features.workspace_creation import builder as workspace_creation_builder


class _FakeBuilderSession:
    def __init__(self):
        self.instances = []
        self.flushes = 0

    def add(self, instance):
        self.instances.append(instance)

    async def flush(self):
        self.flushes += 1

    async def refresh(self, instance):
        return instance


class _FakeWorkflow:
    def __init__(self, workflow_id: str):
        self.id = workflow_id


@pytest.mark.asyncio
async def test_create_widget_persists_tracker_focus_note():
    session = _FakeBuilderSession()
    module = WorkspaceCreationTrackerModule(
        module_type="tracker",
        name="Focus Tracker",
        purpose="Track deep work sessions.",
        layout_role="supporting",
        payload=WorkspaceCreationTrackerPayload(focus_note="Protect maker time before meetings."),
    )

    widget = await workspace_creation_builder._create_widget(
        session,
        workspace_id="workspace-1",
        module=module,
        role_index=0,
        workspace_goal="Protect deep work.",
        include_guidance_notes=True,
    )

    assert widget.config["focusNote"] == "Protect maker time before meetings."


@pytest.mark.asyncio
async def test_create_widget_persists_task_list_with_canonical_filters():
    session = _FakeBuilderSession()
    module = WorkspaceCreationTaskListModule(
        module_type="task_list",
        name="Sprint List",
        purpose="See active sprint work.",
        layout_role="secondary",
        payload=WorkspaceCreationTaskListPayload(
            linked_module_name="Sprint Board",
            sort="due_date_asc",
            filters=WorkspaceCreationTaskListFilters(
                completion="open",
                date="this_week",
            ),
        ),
    )

    widget = await workspace_creation_builder._create_widget(
        session,
        workspace_id="workspace-1",
        module=module,
        role_index=0,
        workspace_goal="Run the sprint.",
        include_guidance_notes=True,
    )

    assert widget.config["filters"]["completion"] == "open"
    assert widget.config["filters"]["date"] == "this_week"


@pytest.mark.asyncio
async def test_create_widget_links_ai_kanban_to_reusable_workflow(monkeypatch: pytest.MonkeyPatch):
    session = _FakeBuilderSession()
    module = WorkspaceCreationKanbanModule(
        module_type="kanban",
        name="Sprint Board",
        purpose="Track the sprint.",
        layout_role="primary",
        payload=WorkspaceCreationKanbanPayload(
            transition_mode="strict",
            columns=[
                WorkspaceCreationKanbanColumn(title="Ready", kind="pending"),
                WorkspaceCreationKanbanColumn(title="In Progress", kind="active"),
                WorkspaceCreationKanbanColumn(title="Done", kind="done"),
            ],
        ),
    )
    captured: dict[str, object] = {}

    async def _fake_create_reusable_workflow_from_columns(
        _session,
        workspace_id: str,
        *,
        name: str,
        columns: list[dict],
        transition_mode: str,
    ):
        captured["workspace_id"] = workspace_id
        captured["name"] = name
        captured["columns"] = columns
        captured["transition_mode"] = transition_mode
        return _FakeWorkflow("wf-ai-1")

    async def _fake_sync_board_workflow(_session, widget, *, commit: bool = False):
        captured["sync_commit"] = commit
        return widget.config

    monkeypatch.setattr(
        workspace_creation_builder.workflow_service,
        "create_reusable_workflow_from_columns",
        _fake_create_reusable_workflow_from_columns,
    )
    monkeypatch.setattr(
        workspace_creation_builder.kanban_service,
        "sync_board_workflow",
        _fake_sync_board_workflow,
    )

    widget = await workspace_creation_builder._create_widget(
        session,
        workspace_id="workspace-1",
        module=module,
        role_index=0,
        workspace_goal="Run the sprint.",
        include_guidance_notes=True,
    )

    assert captured["workspace_id"] == "workspace-1"
    assert captured["name"] == "Sprint Board"
    assert [column["title"] for column in captured["columns"]] == ["Ready", "In Progress", "Done"]
    assert captured["transition_mode"] == "strict"
    assert widget.config["workflowId"] == "wf-ai-1"
    assert widget.config["completionMode"] == "workflow_terminal"
    assert captured["sync_commit"] is False


def test_resolve_task_list_workflow_id_prefers_linked_board_workflow():
    module = WorkspaceCreationTaskListModule(
        module_type="task_list",
        name="Sprint List",
        purpose="See sprint work.",
        layout_role="secondary",
        payload=WorkspaceCreationTaskListPayload(linked_module_name="Sprint Board"),
    )

    linked_board = workspace_creation_builder.Widget(
        id="board-1",
        workspace_id="workspace-1",
        type="kanban",
        name="Sprint Board",
        config={"workflowId": "wf-ai-1"},
        layout={},
    )

    workflow_id = workspace_creation_builder._resolve_task_list_workflow_id(
        module,
        {"sprint board": linked_board},
        [linked_board],
    )

    assert workflow_id == "wf-ai-1"


@pytest.mark.asyncio
async def test_build_workspace_from_blueprint_does_not_commit_mid_build(monkeypatch: pytest.MonkeyPatch):
    session = _FakeBuilderSession()
    blueprint = WorkspaceCreationBlueprint(
        workspace_name="Ops Space",
        workspace_goal="Run operations cleanly.",
        seed_policy={
            "include_example_tasks": False,
            "include_guidance_notes": True,
        },
        modules=[
            WorkspaceCreationTrackerModule(
                module_type="tracker",
                name="Focus Tracker",
                purpose="Track sessions.",
                layout_role="supporting",
                payload=WorkspaceCreationTrackerPayload(focus_note="Protect maker time."),
            ),
        ],
    )

    async def _fake_ensure_simple_tasks_workflow(_session, _workspace_id):
        return None

    async def _fake_get_workspace_or_raise(_session, workspace_id: str, *, include_widgets: bool = False):
        return Workspace(id=workspace_id, name="Ops Space", widgets=[])

    monkeypatch.setattr(
        workspace_creation_builder.workflow_service,
        "ensure_simple_tasks_workflow",
        _fake_ensure_simple_tasks_workflow,
    )
    monkeypatch.setattr(
        workspace_creation_builder.workspace_service,
        "get_workspace_or_raise",
        _fake_get_workspace_or_raise,
    )

    workspace = await workspace_creation_builder.build_workspace_from_blueprint(session, blueprint)

    assert workspace.name == "Ops Space"
    assert session.flushes >= 2
