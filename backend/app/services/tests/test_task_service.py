from datetime import datetime

import pytest

from app.db.models import Task, WorkflowState
from app.services.service_errors import ServiceNotFoundError
from app.services import task_service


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
    def __init__(self, *, tasks=None, states=None, execute_results=None):
        self.tasks = tasks or {}
        self.states = states or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.commits = 0
        self.refreshes = []

    async def get(self, model, entity_id):
        if model is Task:
            return self.tasks.get(entity_id)
        if model is WorkflowState:
            return self.states.get(entity_id)
        return None

    async def execute(self, statement):
        return self.execute_results.pop(0)

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Task):
            self.tasks[instance.id] = instance

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        self.refreshes.append(instance)


@pytest.mark.asyncio
async def test_get_task_or_raise_returns_task():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    session = _FakeSession(tasks={"task-1": task})

    result = await task_service.get_task_or_raise(session, "task-1")

    assert result is task


@pytest.mark.asyncio
async def test_get_task_or_raise_raises_when_missing():
    session = _FakeSession()

    with pytest.raises(ServiceNotFoundError):
        await task_service.get_task_or_raise(session, "missing")


@pytest.mark.asyncio
async def test_list_workspace_tasks_returns_query_results():
    tasks = [Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")]
    session = _FakeSession(execute_results=[_FakeExecuteResult(items=tasks)])

    result = await task_service.list_workspace_tasks(session, "ws-1")

    assert result == tasks


@pytest.mark.asyncio
async def test_update_task_can_change_state_and_touch_timestamp():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        title="Old",
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    state = WorkflowState(id="done", workflow_id="wf-1", name="Done")
    session = _FakeSession(
        tasks={"task-1": task},
        states={"done": state},
        execute_results=[_FakeExecuteResult(items=[object()])],
    )

    result = await task_service.update_task(
        session,
        "task-1",
        title="New",
        current_state_id="done",
    )

    assert result.title == "New"
    assert result.current_state_id == "done"
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)
    assert session.commits == 1


@pytest.mark.asyncio
async def test_update_task_can_mark_completed():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        title="Old",
        completed=False,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    session = _FakeSession(tasks={"task-1": task})

    result = await task_service.update_task(session, "task-1", completed=True)

    assert result.completed is True
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_can_store_estimate_and_tracked_minutes():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        estimate_minutes=None,
        tracked_minutes=0,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    session = _FakeSession(tasks={"task-1": task})

    result = await task_service.update_task(
        session,
        "task-1",
        estimate_minutes=45,
        tracked_minutes=20,
    )

    assert result.estimate_minutes == 45
    assert result.tracked_minutes == 20
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_rejects_state_from_other_workflow():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    state = WorkflowState(id="done", workflow_id="wf-2", name="Done")
    session = _FakeSession(tasks={"task-1": task}, states={"done": state})

    with pytest.raises(ValueError):
        await task_service.update_task(session, "task-1", current_state_id="done")


@pytest.mark.asyncio
async def test_update_task_rejects_disallowed_transition():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    state = WorkflowState(id="done", workflow_id="wf-1", name="Done")
    session = _FakeSession(
        tasks={"task-1": task},
        states={"done": state},
        execute_results=[_FakeExecuteResult(items=[])],
    )

    with pytest.raises(ValueError):
        await task_service.update_task(session, "task-1", current_state_id="done")
