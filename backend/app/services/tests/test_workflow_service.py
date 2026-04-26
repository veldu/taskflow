from datetime import datetime

import pytest

from app.db.models import Task, TaskType, Widget, Workflow, WorkflowState, WorkflowTransition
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
        return self.execute_results.pop(0)

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Workflow):
            self.workflows[instance.id] = instance
        if isinstance(instance, WorkflowState):
            self.states[instance.id] = instance
        if isinstance(instance, WorkflowTransition):
            self.transitions[instance.id] = instance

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
async def test_update_workflow_syncs_implicit_board_name():
    workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    board = Widget(id="board-1", workspace_id="ws-1", type="kanban", name="Board")
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0, category="pending")
    session = _FakeSession(
        workflows={"board-1": workflow},
        widgets={"board-1": board},
        states={"todo": todo},
        execute_results=[_FakeExecuteResult(items=[todo])],
    )

    await workflow_service.update_workflow(session, "board-1", name="Renamed")

    assert workflow.name == "Renamed"
    assert board.name == "Renamed"
    assert board.config["completionMode"] == "manual"


@pytest.mark.asyncio
async def test_is_implicit_workflow_returns_false_when_board_links_reusable_workflow():
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "workflowId": "wf-closed",
            "columnOrder": ["todo"],
            "columns": {"todo": {"id": "todo", "title": "Todo"}},
        },
    )
    session = _FakeSession(widgets={"board-1": board})

    result = await workflow_service.is_implicit_workflow(session, "board-1")

    assert result is False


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
async def test_cleanup_workflow_for_archived_kanban_deletes_unused_implicit_workflow():
    workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        is_archived=True,
        config={"columnOrder": ["todo"], "columns": {"todo": {"id": "todo", "title": "Todo"}}},
    )
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0)
    transition = WorkflowTransition(id="tr-1", workflow_id="board-1", from_state_id="todo", to_state_id="doing")
    session = _FakeSession(
        workflows={"board-1": workflow},
        widgets={"board-1": board},
        states={"todo": todo},
        transitions={"tr-1": transition},
        execute_results=[
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[transition]),
            _FakeExecuteResult(items=[todo]),
        ],
    )

    disposition = await workflow_service.cleanup_workflow_for_archived_kanban(session, board)

    assert disposition == "deleted"
    assert session.deleted == [transition, todo, workflow]


@pytest.mark.asyncio
async def test_sync_implicit_board_from_workflow_derives_terminal_completion_from_done_states():
    workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={
            "completionMode": "manual",
            "columnOrder": ["todo", "done"],
            "columns": {
                "todo": {"id": "todo", "title": "Todo", "kind": "pending"},
                "done": {"id": "done", "title": "Done", "kind": "pending"},
            },
        },
    )
    todo = WorkflowState(id="todo", workflow_id="board-1", name="Todo", position=0, category="pending")
    done = WorkflowState(id="done", workflow_id="board-1", name="Done", position=1, category="done")
    session = _FakeSession(
        workflows={"board-1": workflow},
        widgets={"board-1": board},
        states={"todo": todo, "done": done},
        execute_results=[_FakeExecuteResult(items=[todo, done])],
    )

    await workflow_service.sync_implicit_board_from_workflow(session, workflow)

    assert board.config["completionMode"] == "workflow_terminal"
    assert board.config["columns"]["done"]["kind"] == "done"


@pytest.mark.asyncio
async def test_cleanup_workflow_for_archived_kanban_preserves_referenced_implicit_workflow():
    workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    board = Widget(
        id="board-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        is_archived=True,
        config={"columnOrder": ["todo"], "columns": {"todo": {"id": "todo", "title": "Todo"}}},
    )
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="board-1", current_state_id="todo")
    session = _FakeSession(
        workflows={"board-1": workflow},
        widgets={"board-1": board},
        tasks={"task-1": task},
        execute_results=[_FakeExecuteResult(items=[task])],
    )

    disposition = await workflow_service.cleanup_workflow_for_archived_kanban(session, board)

    assert disposition == "preserved_reusable"
    assert session.deleted == []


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
