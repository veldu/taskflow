from datetime import datetime

import pytest

from app.db.models import Initiative, Task, TaskType, Widget, Workflow, WorkflowState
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
    def __init__(self, *, tasks=None, states=None, task_types=None, initiatives=None, workflows=None, widgets=None, execute_results=None):
        self.tasks = tasks or {}
        self.states = states or {}
        self.task_types = task_types or {}
        self.initiatives = initiatives or {}
        self.workflows = workflows or {}
        self.widgets = widgets or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.commits = 0
        self.refreshes = []

    async def get(self, model, entity_id):
        if model is Task:
            return self.tasks.get(entity_id)
        if model is WorkflowState:
            return self.states.get(entity_id)
        if model is TaskType:
            return self.task_types.get(entity_id)
        if model is Workflow:
            return self.workflows.get(entity_id)
        if model is Initiative:
            return self.initiatives.get(entity_id)
        if model is Widget:
            return self.widgets.get(entity_id)
        return None

    async def execute(self, statement):
        if self.execute_results:
            return self.execute_results.pop(0)
        return _FakeExecuteResult(items=[])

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
    assert result.completed_at is not None
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_clears_completed_at_when_reopened():
    completed_at = datetime(2026, 3, 21, 9, 30, 0)
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        completed=True,
        completed_at=completed_at,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    session = _FakeSession(tasks={"task-1": task})

    result = await task_service.update_task(session, "task-1", completed=False)

    assert result.completed is False
    assert result.completed_at is None
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_preserves_completed_at_when_completed_task_is_edited():
    completed_at = datetime(2026, 3, 21, 9, 30, 0)
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        title="Old",
        completed=True,
        completed_at=completed_at,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    session = _FakeSession(tasks={"task-1": task})

    result = await task_service.update_task(session, "task-1", title="New")

    assert result.title == "New"
    assert result.completed is True
    assert result.completed_at == completed_at


@pytest.mark.asyncio
async def test_update_task_ignores_manual_completed_patch_for_workflow_terminal():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        completed=False,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    state = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", category="pending")
    done_state = WorkflowState(id="done", workflow_id="wf-1", name="Done", category="done")
    session = _FakeSession(
        tasks={"task-1": task},
        states={"todo": state, "done": done_state},
        execute_results=[_FakeExecuteResult(items=[state, done_state])],
    )

    result = await task_service.update_task(session, "task-1", completed=True)

    assert result.completed is False
    assert result.completed_at is None
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_syncs_completed_when_workflow_terminal_state_changes():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        completed=False,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    todo = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", category="pending")
    done = WorkflowState(id="done", workflow_id="wf-1", name="Done", category="done")
    session = _FakeSession(
        tasks={"task-1": task},
        states={"todo": todo, "done": done},
        execute_results=[
            _FakeExecuteResult(items=[object()]),
            _FakeExecuteResult(items=[todo, done]),
        ],
    )

    result = await task_service.update_task(
        session,
        "task-1",
        current_state_id="done",
    )

    assert result.current_state_id == "done"
    assert result.completed is True
    assert result.completed_at is not None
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
async def test_update_task_can_assign_task_type():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id=None,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    task_type = TaskType(id="type-1", workspace_id="ws-1", name="Feature")
    session = _FakeSession(tasks={"task-1": task}, task_types={"type-1": task_type})

    result = await task_service.update_task(
        session,
        "task-1",
        task_type_id="type-1",
        task_type_id_provided=True,
    )

    assert result.task_type_id == "type-1"
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_migrates_to_task_type_default_workflow_and_honors_explicit_target_state():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id="type-1",
        position=2000,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    next_task_type = TaskType(
        id="type-2",
        workspace_id="ws-1",
        name="Bug",
        default_workflow_id="wf-2",
    )
    target_workflow = Workflow(id="wf-2", workspace_id="ws-1", name="Support")
    target_state = WorkflowState(id="doing", workflow_id="wf-2", name="Doing", position=1)
    initial_state = WorkflowState(id="triage", workflow_id="wf-2", name="Triage", position=0)
    existing_target_task = Task(
        id="task-2",
        workspace_id="ws-1",
        workflow_id="wf-2",
        current_state_id="doing",
        position=3000,
    )
    session = _FakeSession(
        tasks={"task-1": task, "task-2": existing_target_task},
        states={"doing": target_state},
        task_types={"type-2": next_task_type},
        workflows={"wf-2": target_workflow},
        execute_results=[
            _FakeExecuteResult(items=[existing_target_task]),
        ],
    )

    result = await task_service.update_task(
        session,
        "task-1",
        task_type_id="type-2",
        task_type_id_provided=True,
        current_state_id="doing",
    )

    assert result.task_type_id == "type-2"
    assert result.workflow_id == "wf-2"
    assert result.current_state_id == "doing"
    assert result.position == 4000
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_keeps_workflow_when_new_task_type_uses_current_workflow():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id=None,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    next_task_type = TaskType(
        id="type-2",
        workspace_id="ws-1",
        name="Bug",
        default_workflow_id="wf-1",
    )
    session = _FakeSession(tasks={"task-1": task}, task_types={"type-2": next_task_type})

    result = await task_service.update_task(
        session,
        "task-1",
        task_type_id="type-2",
        task_type_id_provided=True,
    )

    assert result.task_type_id == "type-2"
    assert result.workflow_id == "wf-1"
    assert result.current_state_id == "todo"
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_can_migrate_explicitly_to_another_workflow_target_state():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        position=2000,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    target_workflow = Workflow(id="wf-2", workspace_id="ws-1", name="Support")
    target_state = WorkflowState(id="doing", workflow_id="wf-2", name="Doing", position=1)
    existing_target_task = Task(
        id="task-2",
        workspace_id="ws-1",
        workflow_id="wf-2",
        current_state_id="doing",
        position=3000,
    )
    session = _FakeSession(
        tasks={"task-1": task, "task-2": existing_target_task},
        states={"doing": target_state},
        workflows={"wf-2": target_workflow},
        execute_results=[
            _FakeExecuteResult(items=[existing_target_task]),
        ],
    )

    result = await task_service.update_task(
        session,
        "task-1",
        workflow_id="wf-2",
        workflow_id_provided=True,
        current_state_id="doing",
    )

    assert result.workflow_id == "wf-2"
    assert result.current_state_id == "doing"
    assert result.position == 4000
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_rejects_explicit_target_state_from_other_workflow_during_migration():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        position=2000,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    foreign_state = WorkflowState(id="doing", workflow_id="wf-3", name="Doing", position=1)
    target_workflow = Workflow(id="wf-2", workspace_id="ws-1", name="Support")
    session = _FakeSession(
        tasks={"task-1": task},
        states={"doing": foreign_state},
        workflows={"wf-2": target_workflow},
    )

    with pytest.raises(ValueError, match="workflow de destino"):
        await task_service.update_task(
            session,
            "task-1",
            workflow_id="wf-2",
            workflow_id_provided=True,
            current_state_id="doing",
        )


@pytest.mark.asyncio
async def test_update_task_explicit_workflow_wins_over_task_type_default_workflow():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        task_type_id=None,
        position=2000,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    next_task_type = TaskType(
        id="type-2",
        workspace_id="ws-1",
        name="Bug",
        default_workflow_id="wf-3",
    )
    target_workflow = Workflow(id="wf-2", workspace_id="ws-1", name="Support")
    initial_state = WorkflowState(id="triage", workflow_id="wf-2", name="Triage", position=0)
    session = _FakeSession(
        tasks={"task-1": task},
        task_types={"type-2": next_task_type},
        workflows={"wf-2": target_workflow},
        execute_results=[
            _FakeExecuteResult(items=[initial_state]),
            _FakeExecuteResult(items=[]),
        ],
    )

    result = await task_service.update_task(
        session,
        "task-1",
        task_type_id="type-2",
        task_type_id_provided=True,
        workflow_id="wf-2",
        workflow_id_provided=True,
    )

    assert result.task_type_id == "type-2"
    assert result.workflow_id == "wf-2"
    assert result.current_state_id == "triage"
    assert result.position == 1000
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_update_task_rejects_null_explicit_workflow():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    session = _FakeSession(tasks={"task-1": task})

    with pytest.raises(ValueError):
        await task_service.update_task(session, "task-1", workflow_id=None, workflow_id_provided=True)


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


@pytest.mark.asyncio
async def test_create_task_uses_task_type_default_workflow():
    task_type = TaskType(
        id="type-1",
        workspace_id="ws-1",
        name="Feature",
        default_workflow_id="wf-1",
    )
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Development")
    state = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", position=0)
    session = _FakeSession(
        task_types={"type-1": task_type},
        workflows={"wf-1": workflow},
        execute_results=[
            _FakeExecuteResult(items=[state]),
            _FakeExecuteResult(items=[]),
        ],
    )

    result = await task_service.create_task(
        session,
        "ws-1",
        title="Build API",
        task_type_id="type-1",
    )

    assert result.workflow_id == "wf-1"
    assert result.current_state_id == "todo"
    assert result.task_type_id == "type-1"
    assert result.position == 1000
    assert result.completed_at is None
    assert session.commits == 1


@pytest.mark.asyncio
async def test_create_task_sets_completed_for_terminal_initial_state():
    task_type = TaskType(
        id="type-1",
        workspace_id="ws-1",
        name="Feature",
        default_workflow_id="wf-1",
    )
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Development")
    state = WorkflowState(id="done", workflow_id="wf-1", name="Done", category="done", position=0)
    session = _FakeSession(
        task_types={"type-1": task_type},
        workflows={"wf-1": workflow},
        states={"done": state},
        execute_results=[
            _FakeExecuteResult(items=[state]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[state]),
        ],
    )

    result = await task_service.create_task(
        session,
        "ws-1",
        title="Close incident",
        task_type_id="type-1",
    )

    assert result.current_state_id == "done"
    assert result.completed is True
    assert result.completed_at == result.created_at
    assert session.commits == 1


@pytest.mark.asyncio
async def test_create_task_can_assign_initiative():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Development")
    state = WorkflowState(id="todo", workflow_id="wf-1", name="Todo", position=0)
    initiative = Initiative(id="init-1", workspace_id="ws-1", title="Launch")
    session = _FakeSession(
        workflows={"wf-1": workflow},
        initiatives={"init-1": initiative},
        execute_results=[
            _FakeExecuteResult(items=[state]),
            _FakeExecuteResult(items=[]),
        ],
    )

    result = await task_service.create_task(
        session,
        "ws-1",
        title="Prepare release",
        workflow_id="wf-1",
        initiative_id="init-1",
    )

    assert result.initiative_id == "init-1"
    assert session.commits == 1


@pytest.mark.asyncio
async def test_update_task_can_assign_initiative():
    task = Task(
        id="task-1",
        workspace_id="ws-1",
        workflow_id="wf-1",
        current_state_id="todo",
        initiative_id=None,
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    initiative = Initiative(id="init-1", workspace_id="ws-1", title="Launch")
    session = _FakeSession(tasks={"task-1": task}, initiatives={"init-1": initiative})

    result = await task_service.update_task(
        session,
        "task-1",
        initiative_id="init-1",
        initiative_id_provided=True,
    )

    assert result.initiative_id == "init-1"
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_create_task_uses_simple_tasks_workflow_when_no_destination_is_provided(monkeypatch):
    simple_workflow = Workflow(id="ws-1::simple-tasks", workspace_id="ws-1", name="Simple Tasks")
    simple_state = WorkflowState(id="todo", workflow_id="ws-1::simple-tasks", name="To Do", position=0)
    session = _FakeSession(
        workflows={"ws-1::simple-tasks": simple_workflow},
        execute_results=[
            _FakeExecuteResult(items=[simple_state]),
            _FakeExecuteResult(items=[]),
        ],
    )

    async def fake_ensure_simple_tasks_workflow(current_session, workspace_id):
        assert current_session is session
        assert workspace_id == "ws-1"
        return simple_workflow

    monkeypatch.setattr(task_service.workflow_service, "ensure_simple_tasks_workflow", fake_ensure_simple_tasks_workflow)

    result = await task_service.create_task(
        session,
        "ws-1",
        title="Task without explicit workflow",
    )

    assert result.workflow_id == "ws-1::simple-tasks"
    assert result.current_state_id == "todo"
    assert result.position == 1000
    assert session.commits == 1
