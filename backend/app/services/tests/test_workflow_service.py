from datetime import datetime

import pytest

from app.db.models import Task, Widget, Workflow, WorkflowState, WorkflowTransition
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
    def __init__(self, items=None):
        self._scalars = _FakeScalarResult(items=items)

    def scalars(self):
        return self._scalars


class _FakeSession:
    def __init__(self, *, workflows=None, widgets=None, states=None, transitions=None, tasks=None, execute_results=None):
        self.workflows = workflows or {}
        self.widgets = widgets or {}
        self.states = states or {}
        self.transitions = transitions or {}
        self.tasks = tasks or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.deleted = []
        self.commits = 0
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
async def test_update_workflow_rejects_implicit_board_workflow():
    workflow = Workflow(id="board-1", workspace_id="ws-1", name="Board Workflow")
    board = Widget(id="board-1", workspace_id="ws-1", type="kanban", name="Board")
    session = _FakeSession(workflows={"board-1": workflow}, widgets={"board-1": board})

    with pytest.raises(ValueError):
        await workflow_service.update_workflow(session, "board-1", name="Renamed")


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
async def test_delete_workflow_rejects_when_tasks_still_use_it():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Reusable")
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    session = _FakeSession(
        workflows={"wf-1": workflow},
        execute_results=[_FakeExecuteResult(items=[task])],
    )

    with pytest.raises(ValueError):
        await workflow_service.delete_workflow(session, "wf-1")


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
