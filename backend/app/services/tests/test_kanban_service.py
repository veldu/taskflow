from datetime import datetime

import pytest

from app.db.models import (
    Initiative,
    Task,
    TaskType,
    Widget,
    Workflow,
    WorkflowState,
    WorkflowTransition,
)
from app.services import kanban_service


class _FakeScalarResult:
    def __init__(self, items=None):
        self._items = items or []

    def all(self):
        return self._items

    def first(self):
        return self._items[0] if self._items else None


class _FakeExecuteResult:
    def __init__(self, items=None):
        self._scalars = _FakeScalarResult(items=items)

    def scalars(self):
        return self._scalars


class _FakeSession:
    def __init__(self, task=None, *, widgets=None, workflows=None, states=None, tasks=None, task_types=None, initiatives=None, execute_results=None):
        self.task = task
        self.widgets = widgets or {}
        self.workflows = workflows or {}
        self.states = states or {}
        self.tasks = tasks or {}
        self.task_types = task_types or {}
        self.initiatives = initiatives or {}
        self.transitions = {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.deleted = []
        self.commits = 0

    async def get(self, model, entity_id):
        if model is Task:
            if self.task and entity_id == self.task.id:
                return self.task
            return self.tasks.get(entity_id)
        if model is Widget:
            return self.widgets.get(entity_id)
        if model is Workflow:
            return self.workflows.get(entity_id)
        if model is WorkflowState:
            return self.states.get(entity_id)
        if model is TaskType:
            return self.task_types.get(entity_id)
        if model is Initiative:
            return self.initiatives.get(entity_id)
        return None

    async def execute(self, statement):
        if self.execute_results:
            return self.execute_results.pop(0)
        statement_sql = str(statement).lower()
        if "workflowstate" in statement_sql:
            return _FakeExecuteResult(items=list(self.states.values()))
        if "workflowtransition" in statement_sql:
            return _FakeExecuteResult(items=list(self.transitions.values()))
        if "tasktype" in statement_sql:
            return _FakeExecuteResult(items=list(self.task_types.values()))
        if " from task " in statement_sql or "from task" in statement_sql:
            tasks = [self.task] if self.task is not None else []
            tasks.extend(self.tasks.values())
            return _FakeExecuteResult(items=tasks)
        return _FakeExecuteResult(items=[])

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Widget):
            self.widgets[instance.id] = instance
        if isinstance(instance, Workflow):
            self.workflows[instance.id] = instance
        if isinstance(instance, WorkflowState):
            self.states[instance.id] = instance
        if isinstance(instance, WorkflowTransition):
            self.transitions[instance.id] = instance
        if isinstance(instance, Task):
            self.tasks[instance.id] = instance

    async def delete(self, instance):
        self.deleted.append(instance)

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        return instance


def test_normalize_board_config_preserves_tag_catalog_under_v2_contract():
    config = kanban_service.normalize_board_config(
        {
            "columnOrder": ["col-1"],
            "columns": {
                "col-1": {"title": "Todo"},
            },
            "tagCatalog": [
                {"id": "tag-1", "label": "Urgente", "color": "#ef4444"},
                {"id": "", "label": "Backend", "color": ""},
                {"id": "dup", "label": "urgente", "color": "#000000"},
            ],
        }
    )

    assert config["version"] == 6
    assert config["workflowId"] is None
    assert config["completionMode"] == "manual"
    assert config["taskTypeIds"] == []
    assert config["columnOrder"] == ["col-1"]
    assert config["columns"]["col-1"]["title"] == "Todo"
    assert config["columns"]["col-1"]["color"] == "#94a3b8"
    assert config["columns"]["col-1"]["kind"] == "pending"
    assert [tag["label"] for tag in config["tagCatalog"]] == ["Urgente", "Backend"]
    assert config["tagCatalog"][1]["color"] == "#38bdf8"


@pytest.mark.asyncio
async def test_sync_board_workflow_hydrates_columns_from_reusable_workflow():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    doing = WorkflowState(id="doing", workflow_id="wf-1", name="Doing", color="#0ea5e9", position=1, category="active")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "completionMode": "manual",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
            "tagCatalog": [{"id": "tag-1", "label": "Urgente", "color": "#ef4444"}],
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"todo": todo, "doing": doing},
        execute_results=[_FakeExecuteResult(items=[todo, doing])],
    )

    config = await kanban_service.sync_board_workflow(session, board)

    assert config["workflowId"] == "wf-1"
    assert config["completionMode"] == "manual"
    assert config["columnOrder"] == ["todo", "doing"]
    assert config["columns"]["todo"]["title"] == "Todo"
    assert config["columns"]["doing"]["kind"] == "active"
    assert config["tagCatalog"] == [{"id": "tag-1", "label": "Urgente", "color": "#ef4444"}]
    assert board.config["columnOrder"] == ["todo", "doing"]
    assert session.commits == 0


@pytest.mark.asyncio
async def test_sync_board_workflow_derives_completion_mode_from_reusable_workflow_states():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", color="#22c55e", position=1, category="done")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "completionMode": "manual",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
            "tagCatalog": [],
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"todo": todo, "done": done},
        execute_results=[_FakeExecuteResult(items=[todo, done])],
    )

    config = await kanban_service.sync_board_workflow(session, board)

    assert config["workflowId"] == "wf-1"
    assert config["completionMode"] == "workflow_terminal"
    assert board.config["completionMode"] == "workflow_terminal"


@pytest.mark.asyncio
async def test_sync_board_workflow_deletes_unused_implicit_workflow_when_linking_reusable():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    implicit_workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    reusable_todo = WorkflowState(id="wf-todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "completionMode": "manual",
            "columnOrder": ["todo"],
            "columns": {"todo": {"title": "Todo"}},
            "tagCatalog": [],
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"board-1": implicit_workflow, "wf-1": workflow},
        states={"wf-todo": reusable_todo},
        execute_results=[_FakeExecuteResult(items=[reusable_todo])],
    )

    config = await kanban_service.sync_board_workflow(session, board)

    assert config["workflowId"] == "wf-1"
    assert session.deleted == []


@pytest.mark.asyncio
async def test_sync_board_workflow_preserves_referenced_implicit_workflow_when_linking_reusable():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    implicit_workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    referenced_task = Task(id="task-1", workspace_id="ws-1", workflow_id="board-1", current_state_id="todo")
    reusable_todo = WorkflowState(id="wf-todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "completionMode": "manual",
            "columnOrder": ["todo"],
            "columns": {"todo": {"title": "Todo"}},
            "tagCatalog": [],
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"board-1": implicit_workflow, "wf-1": workflow},
        tasks={"task-1": referenced_task},
        states={"wf-todo": reusable_todo},
        execute_results=[_FakeExecuteResult(items=[reusable_todo])],
    )

    config = await kanban_service.sync_board_workflow(session, board)

    assert config["workflowId"] == "wf-1"
    assert session.deleted == []
    assert referenced_task.workflow_id == "board-1"


@pytest.mark.asyncio
async def test_sync_board_workflow_migrates_simple_board_to_real_workflow():
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": None,
            "completionMode": "manual",
            "columnOrder": ["todo", "doing"],
            "columns": {
                "todo": {"title": "Todo", "color": "#64748b", "kind": "pending"},
                "doing": {"title": "Doing", "color": "#0ea5e9", "kind": "active"},
            },
            "tagCatalog": [],
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
    )

    config = await kanban_service.sync_board_workflow(session, board)

    assert isinstance(config["workflowId"], str)
    assert config["workflowId"]
    assert board.config["workflowId"] == config["workflowId"]
    assert session.workflows[config["workflowId"]].name == "Board"
    assert session.states["todo"].workflow_id == config["workflowId"]
    assert session.states["doing"].workflow_id == config["workflowId"]


@pytest.mark.asyncio
async def test_sync_board_workflow_creates_linked_workflow_when_link_target_is_missing():
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-missing",
            "completionMode": "manual",
            "columnOrder": ["todo", "doing"],
            "columns": {
                "todo": {"title": "Todo", "color": "#64748b", "kind": "pending"},
                "doing": {"title": "Doing", "color": "#0ea5e9", "kind": "active"},
            },
            "tagCatalog": [],
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
    )

    config = await kanban_service.sync_board_workflow(session, board)

    assert isinstance(config["workflowId"], str)
    assert config["workflowId"]
    assert board.config["workflowId"] == config["workflowId"]
    assert session.states["todo"].workflow_id == config["workflowId"]
    assert session.states["doing"].workflow_id == config["workflowId"]


@pytest.mark.asyncio
async def test_delete_task_allows_deletion_when_board_cannot_be_resolved(monkeypatch):
    task = kanban_service.Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-missing",
        current_state_id="todo",
    )
    session = _FakeSession(task)

    async def _missing_board(*args, **kwargs):
        raise kanban_service.KanbanDomainError("Board kanban no encontrado.")

    async def _noop_compact_positions(*args, **kwargs):
        return []

    monkeypatch.setattr(kanban_service, "get_board_widget", _missing_board)
    monkeypatch.setattr(kanban_service, "compact_positions", _noop_compact_positions)

    await kanban_service.delete_task(session, "task-1")

    assert session.deleted == [task]
    assert session.commits == 2


@pytest.mark.asyncio
async def test_list_tasks_filters_shared_board_by_task_type_ids():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Backend",
        config={
            "workflowId": "wf-1",
            "taskTypeIds": ["type-1"],
            "completionMode": "manual",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
        },
    )
    feature_task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id="type-1",
        title="Feature",
        position=1000,
    )
    bug_task = Task(
        id="task-2",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id="type-2",
        title="Bug",
        position=2000,
    )
    untyped_task = Task(
        id="task-3",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id=None,
        title="Untyped",
        position=3000,
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"todo": todo},
        execute_results=[
            _FakeExecuteResult(items=[todo]),
            _FakeExecuteResult(items=[feature_task, bug_task, untyped_task]),
        ],
    )

    tasks = await kanban_service.list_tasks(session, "board-1")

    assert [task.id for task in tasks] == ["task-1"]


@pytest.mark.asyncio
async def test_create_task_defaults_to_first_board_task_type_filter():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    task_type = TaskType(id="type-1", workspace_id="ws-1", name="Feature")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Backend",
        config={
            "workflowId": "wf-1",
            "taskTypeIds": ["type-1"],
            "completionMode": "manual",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"todo": todo},
        task_types={"type-1": task_type},
        execute_results=[
            _FakeExecuteResult(items=[todo]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[]),
        ],
    )

    task = await kanban_service.create_task(
        session,
        board_widget_id="board-1",
        column_id="todo",
        title="New Feature",
    )

    assert task.task_type_id == "type-1"
    assert session.commits == 1


@pytest.mark.asyncio
async def test_create_task_persists_due_date_initiative_and_estimate():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", color="#64748b", position=0, category="pending")
    initiative = Initiative(id="initiative-1", workspace_id="ws-1", title="Work Club")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Backend",
        config={
            "workflowId": "wf-1",
            "taskTypeIds": [],
            "completionMode": "manual",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"todo": todo},
        initiatives={"initiative-1": initiative},
        execute_results=[
            _FakeExecuteResult(items=[todo]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[]),
        ],
    )

    task = await kanban_service.create_task(
        session,
        board_widget_id="board-1",
        column_id="todo",
        title="New Feature",
        due_date=datetime(2026, 3, 30, 12, 0, 0).date(),
        initiative_id="initiative-1",
        estimate_minutes=90,
    )

    assert task.due_date.isoformat() == "2026-03-30"
    assert task.initiative_id == "initiative-1"
    assert task.estimate_minutes == 90


@pytest.mark.asyncio
async def test_create_task_marks_completed_when_terminal_board_creates_in_done_column():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", color="#22c55e", position=0, category="done")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Backend",
        config={
            "workflowId": "wf-1",
            "taskTypeIds": [],
            "completionMode": "workflow_terminal",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"done": done},
        execute_results=[
            _FakeExecuteResult(items=[done]),
            _FakeExecuteResult(items=[]),
        ],
    )

    task = await kanban_service.create_task(
        session,
        board_widget_id="board-1",
        column_id="done",
        title="Shipped",
    )

    assert task.completed is True
    assert task.completed_at == task.created_at
    assert session.commits == 1


@pytest.mark.asyncio
async def test_move_task_syncs_completed_for_workflow_terminal():
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0, category="pending")
    done = WorkflowState(id="done", workflow_id="board-1", name="Done", position=1, category="done")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "completionMode": "workflow_terminal",
            "columnOrder": ["todo", "done"],
            "columns": {
                "todo": {"title": "Todo"},
                "done": {"title": "Done", "kind": "done"},
            },
        },
    )
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="board-1",
        current_state_id="todo",
        completed=False,
        position=1000,
    )
    session = _FakeSession(
        task=task,
        widgets={"board-1": board},
        states={"todo": todo, "done": done},
        execute_results=[
            _FakeExecuteResult(items=[todo, done]),
            _FakeExecuteResult(items=[todo, done]),
            _FakeExecuteResult(items=[object()]),
            _FakeExecuteResult(items=[]),
        ],
    )

    result = await kanban_service.move_task(
        session,
        task_id="task-1",
        target_column_id="done",
        target_index=0,
    )

    assert result.current_state_id == "done"
    assert result.completed is True
    assert result.completed_at is not None
    assert session.commits == 2


@pytest.mark.asyncio
async def test_move_task_clears_completed_at_when_leaving_terminal_done_state():
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0, category="pending")
    done = WorkflowState(id="done", workflow_id="board-1", name="Done", position=1, category="done")
    completed_at = datetime(2026, 3, 21, 9, 30, 0)
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="board-1",
        current_state_id="done",
        completed=True,
        completed_at=completed_at,
        position=1000,
    )
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "completionMode": "workflow_terminal",
            "columnOrder": ["todo", "done"],
            "columns": {
                "todo": {"title": "Todo"},
                "done": {"title": "Done", "kind": "done"},
            },
        },
    )
    session = _FakeSession(
        task=task,
        widgets={"board-1": board},
        states={"todo": todo, "done": done},
        execute_results=[
            _FakeExecuteResult(items=[todo, done]),
            _FakeExecuteResult(items=[todo, done]),
            _FakeExecuteResult(items=[object()]),
            _FakeExecuteResult(items=[]),
        ],
    )

    result = await kanban_service.move_task(
        session,
        task_id="task-1",
        target_column_id="todo",
        target_index=0,
    )

    assert result.current_state_id == "todo"
    assert result.completed is False
    assert result.completed_at is None
    assert session.commits == 2


@pytest.mark.asyncio
async def test_move_task_resolves_target_position_without_counting_the_same_task(monkeypatch):
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0, category="pending")
    doing = WorkflowState(id="doing", workflow_id="board-1", name="Doing", position=1, category="active")
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="board-1",
        current_state_id="todo",
        completed=False,
        position=1000,
    )
    session = _FakeSession(task=task, states={"todo": todo, "doing": doing})
    captured: dict[str, object] = {}

    async def _fake_get_workflow_presentation(*args, **kwargs):
        return {
            "id": "board-1",
            "column_order": ["todo", "doing"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"},
                "doing": {"id": "doing", "title": "Doing", "color": "#0ea5e9", "kind": "active"},
            },
            "completion_mode": "manual",
        }

    async def _fake_can_transition_to(*args, **kwargs):
        return True

    async def _fake_resolve_insert_position(*args, **kwargs):
        captured["exclude_task_id"] = kwargs.get("exclude_task_id")
        captured["target_index"] = kwargs.get("target_index")
        return 2500

    monkeypatch.setattr(kanban_service, "get_workflow_presentation", _fake_get_workflow_presentation)
    monkeypatch.setattr(kanban_service, "can_transition_to", _fake_can_transition_to)
    monkeypatch.setattr(kanban_service, "_resolve_insert_position", _fake_resolve_insert_position)

    result = await kanban_service.move_task(
        session,
        task_id="task-1",
        target_column_id="doing",
        target_index=1,
    )

    assert captured == {"exclude_task_id": "task-1", "target_index": 1}
    assert result.current_state_id == "doing"
    assert session.commits == 2


@pytest.mark.asyncio
async def test_get_workflow_presentation_derives_completion_mode_from_workflow_states():
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0, category="done")
    session = _FakeSession(
        states={"todo": todo},
        execute_results=[_FakeExecuteResult(items=[todo])],
    )

    workflow = await kanban_service.get_workflow_presentation(session, "ws-1", "board-1")

    assert workflow["completion_mode"] == "workflow_terminal"


@pytest.mark.asyncio
async def test_get_workflow_presentation_uses_reusable_workflow_states_instead_of_boards():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", position=0, category="done")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        config={
            "workflowId": "wf-1",
            "completionMode": "manual",
            "columnOrder": ["legacy"],
            "columns": {"legacy": {"title": "Legacy"}},
        },
    )
    session = _FakeSession(
        widgets={"board-1": board},
        workflows={"wf-1": workflow},
        states={"done": done},
        execute_results=[_FakeExecuteResult(items=[done]), _FakeExecuteResult(items=[done])],
    )

    workflow_presentation = await kanban_service.get_workflow_presentation(session, "ws-1", "wf-1")

    assert workflow_presentation["completion_mode"] == "workflow_terminal"
