from datetime import datetime

import pytest

from app.db.models import (
    Task,
    TaskType,
    Widget,
    Workflow,
    WorkflowState,
    WorkflowTransition,
)
from app.services import workflow_service
from app.services.service_errors import ServiceNotFoundError


class _FakeScalarResult:
    def __init__(self, items=None):
        self._items = items or []

    def all(self):
        return self._items

    def first(self):
        return self._items[0] if self._items else None


class _FakeExecuteResult:
    def __init__(self, items=None, rowcount=None):
        self._scalars = _FakeScalarResult(items=items)
        self.rowcount = rowcount

    def scalars(self):
        return self._scalars


class _FakeSession:
    def __init__(self, *, workflows=None, widgets=None, states=None, transitions=None, tasks=None, task_types=None, execute_results=None):
        self.workflows = workflows or {}
        self.widgets = widgets or {}
        self.states = states or {}
        self.transitions = transitions or {}
        self.tasks = tasks or {}
        self.task_types = task_types or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.deleted = []
        self.commits = 0
        self.rollbacks = 0
        self.refreshes = []

    async def get(self, model, entity_id):
        if model is Workflow:
            return self.workflows.get(entity_id)
        if model is Widget:
            return self.widgets.get(entity_id)
        if model is WorkflowState:
            return self.states.get(entity_id)
        if model is WorkflowTransition:
            return self.transitions.get(entity_id)
        if model is Task:
            return self.tasks.get(entity_id)
        if model is TaskType:
            return self.task_types.get(entity_id)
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
            return _FakeExecuteResult(items=list(self.tasks.values()))
        if " from widget " in statement_sql or "from widget" in statement_sql:
            return _FakeExecuteResult(items=list(self.widgets.values()))
        if " from workflow " in statement_sql or "from workflow" in statement_sql:
            return _FakeExecuteResult(items=list(self.workflows.values()))
        return _FakeExecuteResult(items=[])

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Workflow):
            self.workflows[instance.id] = instance
        if isinstance(instance, Widget):
            self.widgets[instance.id] = instance
        if isinstance(instance, WorkflowState):
            self.states[instance.id] = instance
        if isinstance(instance, WorkflowTransition):
            self.transitions[instance.id] = instance
        if isinstance(instance, Task):
            self.tasks[instance.id] = instance
        if isinstance(instance, TaskType):
            self.task_types[instance.id] = instance

    async def delete(self, instance):
        self.deleted.append(instance)

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        self.refreshes.append(instance)

    async def flush(self):
        return None

    async def rollback(self):
        self.rollbacks += 1


@pytest.mark.asyncio
async def test_get_workflow_or_raise_returns_workflow():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Product")
    session = _FakeSession(workflows={"wf-1": workflow})

    result = await workflow_service.get_workflow_or_raise(session, "wf-1")

    assert result is workflow


@pytest.mark.asyncio
async def test_get_workflow_or_raise_raises_when_missing():
    session = _FakeSession()

    with pytest.raises(ServiceNotFoundError):
        await workflow_service.get_workflow_or_raise(session, "missing")


@pytest.mark.asyncio
async def test_create_workflow_persists_new_reusable_workflow():
    session = _FakeSession()

    workflow = await workflow_service.create_workflow(session, "ws-1", name=" Product Roadmap ")

    assert workflow.workspace_id == "ws-1"
    assert workflow.name == "Product Roadmap"
    assert session.commits == 1
    created_states = [instance for instance in session.added if isinstance(instance, WorkflowState)]
    created_transitions = [instance for instance in session.added if isinstance(instance, WorkflowTransition)]
    assert len(created_states) == 2
    assert [state.name for state in sorted(created_states, key=lambda item: item.position)] == ["To Do", "In Progress"]
    assert len(created_transitions) == 2


@pytest.mark.asyncio
async def test_create_reusable_workflow_from_columns_supports_strict_transitions():
    session = _FakeSession()

    workflow = await workflow_service.create_reusable_workflow_from_columns(
        session,
        "ws-1",
        name="Sprint Board",
        columns=[
            {"title": "Ready for Dev", "kind": "pending", "color": "#64748b"},
            {"title": "In Progress", "kind": "active", "color": "#0ea5e9"},
            {"title": "In Review", "kind": "active", "color": "#f59e0b"},
            {"title": "Testing", "kind": "active", "color": "#8b5cf6"},
            {"title": "Done", "kind": "done", "color": "#22c55e"},
            {"title": "Discarded", "kind": "cancelled", "color": "#ef4444"},
        ],
        transition_mode="strict",
    )

    created_states = sorted(
        [instance for instance in session.added if isinstance(instance, WorkflowState)],
        key=lambda item: item.position,
    )
    created_transitions = [instance for instance in session.added if isinstance(instance, WorkflowTransition)]
    transition_pairs = {(transition.from_state_id, transition.to_state_id) for transition in created_transitions}
    state_ids = {state.name: state.id for state in created_states}

    assert workflow.workspace_id == "ws-1"
    assert [state.name for state in created_states] == [
        "Ready for Dev",
        "In Progress",
        "In Review",
        "Testing",
        "Done",
        "Discarded",
    ]
    assert (state_ids["Ready for Dev"], state_ids["In Progress"]) in transition_pairs
    assert (state_ids["In Progress"], state_ids["In Review"]) in transition_pairs
    assert (state_ids["In Review"], state_ids["Testing"]) in transition_pairs
    assert (state_ids["Testing"], state_ids["Done"]) in transition_pairs
    assert (state_ids["In Progress"], state_ids["Discarded"]) in transition_pairs
    assert (state_ids["Discarded"], state_ids["Ready for Dev"]) in transition_pairs
    assert (state_ids["Ready for Dev"], state_ids["Done"]) not in transition_pairs


@pytest.mark.asyncio
async def test_sync_linked_boards_from_workflow_updates_board_config():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Release Flow")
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
            "columns": {"legacy": {"id": "legacy", "title": "Legacy", "kind": "pending", "color": "#94a3b8"}},
            "taskTypeIds": ["type-1"],
            "tagCatalog": [{"id": "tag-1", "label": "Urgente", "color": "#ef4444"}],
        },
    )
    session = _FakeSession(
        workflows={"wf-1": workflow},
        widgets={"board-1": board},
        states={"todo": todo, "done": done},
    )

    await workflow_service.sync_linked_boards_from_workflow(session, workflow)

    assert board.config["workflowId"] == "wf-1"
    assert board.config["completionMode"] == "workflow_terminal"
    assert board.config["columnOrder"] == ["todo", "done"]
    assert board.config["columns"]["done"]["kind"] == "done"
    assert board.config["taskTypeIds"] == ["type-1"]
    assert board.config["tagCatalog"] == [{"id": "tag-1", "label": "Urgente", "color": "#ef4444"}]


@pytest.mark.asyncio
async def test_list_linked_board_widgets_returns_only_matching_active_boards():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Release Flow")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "columnOrder": ["todo"],
            "columns": {"todo": {"id": "todo", "title": "Todo"}},
        },
    )
    archived_board = Widget(
        id="board-2",
        workspace_id="ws-1",
        type="kanban",
        name="Archived",
        is_archived=True,
        config={"workflowId": "wf-1", "columnOrder": ["todo"], "columns": {"todo": {"id": "todo", "title": "Todo"}}},
    )
    other_board = Widget(
        id="board-3",
        workspace_id="ws-1",
        type="kanban",
        name="Other",
        config={"workflowId": "wf-2", "columnOrder": ["todo"], "columns": {"todo": {"id": "todo", "title": "Todo"}}},
    )
    session = _FakeSession(
        workflows={"wf-1": workflow},
        widgets={"board-1": board, "board-2": archived_board, "board-3": other_board},
        execute_results=[_FakeExecuteResult(items=[board, other_board])],
    )

    result = await workflow_service.list_linked_board_widgets(session, "wf-1")

    assert [widget.id for widget in result] == ["board-1"]


@pytest.mark.asyncio
async def test_create_workflow_state_inserts_and_reindexes_positions():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", position=0)
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", position=1)
    session = _FakeSession(
        workflows={"wf-1": workflow},
        states={"todo": todo, "done": done},
        execute_results=[_FakeExecuteResult(items=[todo, done])],
    )

    updated_workflow = await workflow_service.create_workflow_state(
        session,
        "wf-1",
        state_id="doing",
        name="Doing",
        color="#f59e0b",
        position=1,
        category="active",
    )

    assert updated_workflow is workflow
    assert session.states["todo"].position == 0
    assert session.states["doing"].position == 1
    assert session.states["done"].position == 2
    assert session.commits == 1


@pytest.mark.asyncio
async def test_delete_workflow_state_deletes_state_atomically_when_unused():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", position=0)
    doing = WorkflowState(id="doing", workflow_id="wf-1", name="Doing", position=1)
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", position=2)
    session = _FakeSession(
        workflows={"wf-1": workflow},
        states={"todo": todo, "doing": doing, "done": done},
        execute_results=[
            _FakeExecuteResult(items=[todo, doing, done]),
            _FakeExecuteResult(rowcount=2),
            _FakeExecuteResult(rowcount=1),
        ],
    )

    result = await workflow_service.delete_workflow_state(session, "doing")

    assert result is workflow
    assert todo.position == 0
    assert done.position == 1
    assert workflow in session.added
    assert session.commits == 1
    assert session.rollbacks == 0


@pytest.mark.asyncio
async def test_delete_workflow_state_rejects_when_state_is_referenced_during_atomic_delete():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", position=0)
    doing = WorkflowState(id="doing", workflow_id="wf-1", name="Doing", position=1)
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", position=2)
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="doing")
    session = _FakeSession(
        workflows={"wf-1": workflow},
        states={"todo": todo, "doing": doing, "done": done},
        tasks={"task-1": task},
        execute_results=[
            _FakeExecuteResult(items=[todo, doing, done]),
            _FakeExecuteResult(rowcount=2),
            _FakeExecuteResult(rowcount=0),
            _FakeExecuteResult(items=[task]),
        ],
    )

    with pytest.raises(ValueError, match="ya está asignado a tareas"):
        await workflow_service.delete_workflow_state(session, "doing")

    assert session.commits == 0
    assert session.rollbacks == 1


@pytest.mark.asyncio
async def test_delete_workflow_rejects_when_tasks_still_use_it():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    session = _FakeSession(
        workflows={"wf-1": workflow},
        execute_results=[
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[task]),
        ],
    )

    with pytest.raises(ValueError):
        await workflow_service.delete_workflow(session, "wf-1")


@pytest.mark.asyncio
async def test_delete_workflow_rejects_when_boards_still_link_to_it():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    linked_board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-1",
            "columnOrder": ["todo"],
            "columns": {"todo": {"id": "todo", "title": "Todo"}},
        },
    )
    session = _FakeSession(
        workflows={"wf-1": workflow},
        widgets={"board-1": linked_board},
        execute_results=[
            _FakeExecuteResult(items=[linked_board]),
        ],
    )

    with pytest.raises(ValueError, match="enlazado a boards"):
        await workflow_service.delete_workflow(session, "wf-1")


@pytest.mark.asyncio
async def test_migrate_legacy_board_workflow_repoints_tasks_and_task_types():
    legacy_workflow = Workflow(id="board-1", workspace_id="ws-1", name="Kanban")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Engineering Board",
        config={
            "columnOrder": ["todo"],
            "columns": {"todo": {"id": "todo", "title": "Todo", "color": "#64748b", "kind": "pending"}},
        },
    )
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0)
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="board-1", current_state_id="todo")
    task_type = TaskType(id="type-1", workspace_id="ws-1", name="Feature", default_workflow_id="board-1")
    session = _FakeSession(
        workflows={"board-1": legacy_workflow},
        widgets={"board-1": board},
        states={"todo": todo},
        tasks={"task-1": task},
        task_types={"type-1": task_type},
        execute_results=[
            _FakeExecuteResult(items=[todo]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[task]),
            _FakeExecuteResult(items=[task_type]),
        ],
    )

    migrated = await workflow_service.migrate_legacy_board_workflow(session, board, board.config)

    assert migrated.id != "board-1"
    assert migrated.name == "Engineering Board"
    assert task.workflow_id == migrated.id
    assert task_type.default_workflow_id == migrated.id
    assert todo.workflow_id == migrated.id
    assert legacy_workflow in session.deleted


@pytest.mark.asyncio
async def test_list_workspace_workflows_returns_all_persisted_workflows():
    archived_board_workflow = Workflow(id="board-1", workspace_id="ws-1", name="Former Board Flow")
    reusable_workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    session = _FakeSession(
        workflows={"board-1": archived_board_workflow, "wf-1": reusable_workflow},
        execute_results=[_FakeExecuteResult(items=[archived_board_workflow, reusable_workflow])],
    )

    workflows = await workflow_service.list_workspace_workflows(session, "ws-1")

    assert [workflow.id for workflow in workflows] == ["board-1", "wf-1"]


@pytest.mark.asyncio
async def test_create_workflow_transition_rejects_duplicates():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo")
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done")
    transition = WorkflowTransition(id="tr-1", workflow_id="wf-1", from_state_id="todo", to_state_id="done")
    session = _FakeSession(
        workflows={"wf-1": workflow},
        states={"todo": todo, "done": done},
        execute_results=[_FakeExecuteResult(items=[transition])],
    )

    with pytest.raises(ValueError):
        await workflow_service.create_workflow_transition(
            session,
            "wf-1",
            from_state_id="todo",
            to_state_id="done",
        )


@pytest.mark.asyncio
async def test_delete_workflow_transition_returns_workflow():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable", updated_at=datetime(2026, 3, 20, 10, 0, 0))
    transition = WorkflowTransition(id="tr-1", workflow_id="wf-1", from_state_id="todo", to_state_id="done")
    session = _FakeSession(
        workflows={"wf-1": workflow},
        transitions={"tr-1": transition},
    )

    result = await workflow_service.delete_workflow_transition(session, "tr-1")

    assert result is workflow
    assert session.deleted == [transition]
    assert session.commits == 1


@pytest.mark.asyncio
async def test_ensure_simple_tasks_workflow_creates_system_workflow_with_default_states():
    session = _FakeSession()

    workflow = await workflow_service.ensure_simple_tasks_workflow(session, "ws-1")

    assert workflow.id == workflow_service.get_simple_tasks_workflow_id("ws-1")
    assert workflow.workspace_id == "ws-1"
    assert workflow.name == workflow_service.SIMPLE_TASKS_WORKFLOW_NAME
    created_states = [instance for instance in session.added if isinstance(instance, WorkflowState)]
    created_transitions = [instance for instance in session.added if isinstance(instance, WorkflowTransition)]
    assert [state.name for state in created_states] == ["To Do", "Done"]
    assert len(created_transitions) == 2


@pytest.mark.asyncio
async def test_ensure_simple_tasks_workflow_reuses_existing_workflow_with_states():
    workflow = Workflow(
        id=workflow_service.get_simple_tasks_workflow_id("ws-1"),
        workspace_id="ws-1",
        name="Simple Tasks",
    )
    todo = WorkflowState(id="todo", workflow_id=workflow.id, name="Todo", position=0)
    done = WorkflowState(id="done", workflow_id=workflow.id, name="Done", position=1)
    session = _FakeSession(
        workflows={workflow.id: workflow},
        states={todo.id: todo, done.id: done},
        execute_results=[_FakeExecuteResult(items=[todo, done])],
    )

    result = await workflow_service.ensure_simple_tasks_workflow(session, "ws-1")

    assert result is workflow
    assert session.added == []
