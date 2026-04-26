from datetime import datetime

import pytest

from app.db.models import Initiative, Task, TaskTimeEntry
from app.services import temporal_service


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
    def __init__(self, *, tasks=None, time_entries=None, initiatives=None, execute_results=None):
        self.tasks = tasks or {}
        self.time_entries = time_entries or {}
        self.initiatives = initiatives or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.deleted = []
        self.commits = 0
        self.refreshes = []

    async def get(self, model, entity_id):
        name = getattr(model, "__name__", "")
        if name == "Task":
            return self.tasks.get(entity_id)
        if name == "TaskTimeEntry":
            return self.time_entries.get(entity_id)
        if name == "Initiative":
            return self.initiatives.get(entity_id)
        return None

    async def execute(self, statement):
        if self.execute_results:
            return self.execute_results.pop(0)
        return _FakeExecuteResult(items=[])

    def add(self, instance):
        self.added.append(instance)
        name = instance.__class__.__name__
        if name == "Task":
            self.tasks[instance.id] = instance
        if name == "TaskTimeEntry":
            self.time_entries[instance.id] = instance

    async def delete(self, instance):
        self.deleted.append(instance)
        name = instance.__class__.__name__
        if name == "TaskTimeEntry":
            self.time_entries.pop(instance.id, None)

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        self.refreshes.append(instance)


@pytest.mark.asyncio
async def test_create_time_entry_closes_previous_active_entry_and_recalculates_minutes():
    current_task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo", tracked_minutes=0)
    previous_task = Task(id="task-2", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo", tracked_minutes=0)
    active_entry = TaskTimeEntry(
        id="entry-open",
        workspace_id="ws-1",
        task_id="task-2",
        started_at=datetime(2026, 3, 29, 9, 0, 0),
        ended_at=None,
        source="tracker",
    )
    session = _FakeSession(
        tasks={"task-1": current_task, "task-2": previous_task},
        time_entries={"entry-open": active_entry},
        execute_results=[
            _FakeExecuteResult(items=[active_entry]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[active_entry]),
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[]),
        ],
    )

    result = await temporal_service.create_time_entry(
        session,
        "ws-1",
        "task-1",
        started_at=datetime(2026, 3, 29, 10, 0, 0),
        ended_at=None,
        source="tracker",
        notes="",
        metadata={},
    )

    assert active_entry.ended_at == datetime(2026, 3, 29, 10, 0, 0)
    assert previous_task.tracked_minutes == 60
    assert result.task_id == "task-1"
    assert session.commits == 1


@pytest.mark.asyncio
async def test_create_time_entry_rejects_overlap_in_workspace():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo")
    overlapping_entry = TaskTimeEntry(
        id="entry-1",
        workspace_id="ws-1",
        task_id="task-1",
        started_at=datetime(2026, 3, 29, 9, 0, 0),
        ended_at=datetime(2026, 3, 29, 10, 0, 0),
        source="manual",
    )
    session = _FakeSession(
        tasks={"task-1": task},
        execute_results=[
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[overlapping_entry]),
        ],
    )

    with pytest.raises(ValueError):
        await temporal_service.create_time_entry(
            session,
            "ws-1",
            "task-1",
            started_at=datetime(2026, 3, 29, 9, 30, 0),
            ended_at=datetime(2026, 3, 29, 10, 30, 0),
            source="manual",
            notes="",
            metadata={},
        )


@pytest.mark.asyncio
async def test_serialize_initiative_derives_progress():
    initiative = Initiative(id="init-1", workspace_id="ws-1", title="Launch", status="active")
    tasks = [
        Task(
            id="task-1",
            workspace_id="ws-1",
            workflow_id="wf-1",
            current_state_id="todo",
            initiative_id="init-1",
            completed=True,
            estimate_minutes=45,
            tracked_minutes=30,
        ),
        Task(
            id="task-2",
            workspace_id="ws-1",
            workflow_id="wf-1",
            current_state_id="todo",
            initiative_id="init-1",
            completed=False,
            estimate_minutes=90,
            tracked_minutes=15,
        ),
    ]
    session = _FakeSession(
        initiatives={"init-1": initiative},
        execute_results=[_FakeExecuteResult(items=tasks)],
    )

    payload = await temporal_service.serialize_initiative(session, initiative)

    assert payload["progress"] == 0.5
    assert payload["total_task_count"] == 2
    assert payload["completed_task_count"] == 1
    assert payload["total_estimate_minutes"] == 135
    assert payload["total_tracked_minutes"] == 45
    assert payload["status"] == "active"


@pytest.mark.asyncio
async def test_update_time_entry_normalizes_aware_datetime_when_closing_entry():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo", tracked_minutes=0)
    entry = TaskTimeEntry(
        id="entry-1",
        workspace_id="ws-1",
        task_id="task-1",
        started_at=datetime(2026, 3, 30, 16, 33, 24),
        ended_at=None,
        source="tracker",
    )
    session = _FakeSession(
        tasks={"task-1": task},
        time_entries={"entry-1": entry},
        execute_results=[
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[entry]),
        ],
    )

    result = await temporal_service.update_time_entry(
        session,
        "entry-1",
        ended_at=datetime.fromisoformat("2026-03-30T16:40:00+00:00"),
        ended_at_provided=True,
    )

    assert result.ended_at == datetime(2026, 3, 30, 16, 40, 0)
    assert task.tracked_minutes == 6


@pytest.mark.asyncio
async def test_update_time_entry_recalculates_tracked_minutes_when_duration_shrinks():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo", tracked_minutes=30)
    entry = TaskTimeEntry(
        id="entry-1",
        workspace_id="ws-1",
        task_id="task-1",
        started_at=datetime(2026, 3, 30, 16, 0, 0),
        ended_at=datetime(2026, 3, 30, 16, 30, 0),
        source="manual",
    )
    session = _FakeSession(
        tasks={"task-1": task},
        time_entries={"entry-1": entry},
        execute_results=[
            _FakeExecuteResult(items=[]),
            _FakeExecuteResult(items=[entry]),
        ],
    )

    result = await temporal_service.update_time_entry(
        session,
        "entry-1",
        ended_at=datetime(2026, 3, 30, 16, 15, 0),
        ended_at_provided=True,
    )

    assert result.ended_at == datetime(2026, 3, 30, 16, 15, 0)
    assert task.tracked_minutes == 15


@pytest.mark.asyncio
async def test_delete_time_entry_recalculates_tracked_minutes_to_zero():
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo", tracked_minutes=15)
    entry = TaskTimeEntry(
        id="entry-1",
        workspace_id="ws-1",
        task_id="task-1",
        started_at=datetime(2026, 3, 30, 16, 0, 0),
        ended_at=datetime(2026, 3, 30, 16, 15, 0),
        source="manual",
    )
    session = _FakeSession(
        tasks={"task-1": task},
        time_entries={"entry-1": entry},
        execute_results=[
            _FakeExecuteResult(items=[]),
        ],
    )

    await temporal_service.delete_time_entry(session, "entry-1")

    assert task.tracked_minutes == 0
    assert session.deleted == [entry]
    assert session.commits == 1
