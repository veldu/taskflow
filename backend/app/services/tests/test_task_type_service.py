from datetime import datetime

import pytest

from app.db.models import Task, TaskType, Workflow
from app.services import task_type_service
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
    def __init__(self, *, task_types=None, workflows=None, tasks=None, execute_results=None):
        self.task_types = task_types or {}
        self.workflows = workflows or {}
        self.tasks = tasks or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.deleted = []
        self.commits = 0
        self.refreshes = []

    async def get(self, model, entity_id):
        if model is TaskType:
            return self.task_types.get(entity_id)
        if model is Workflow:
            return self.workflows.get(entity_id)
        if model is Task:
            return self.tasks.get(entity_id)
        return None

    async def execute(self, statement):
        return self.execute_results.pop(0)

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, TaskType):
            self.task_types[instance.id] = instance

    async def delete(self, instance):
        self.deleted.append(instance)

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        self.refreshes.append(instance)


@pytest.mark.asyncio
async def test_create_task_type_accepts_default_workflow_from_same_workspace():
    workflow = Workflow(id="wf-1", workspace_id="ws-1", name="Development")
    session = _FakeSession(workflows={"wf-1": workflow})

    task_type = await task_type_service.create_task_type(
        session,
        "ws-1",
        name="Feature",
        icon="sparkles",
        color="#0ea5e9",
        default_workflow_id="wf-1",
    )

    assert task_type.workspace_id == "ws-1"
    assert task_type.default_workflow_id == "wf-1"
    assert session.commits == 1


@pytest.mark.asyncio
async def test_update_task_type_can_clear_default_workflow():
    task_type = TaskType(
        id="type-1",
        workspace_id="ws-1",
        name="Feature",
        default_workflow_id="wf-1",
        updated_at=datetime(2026, 3, 20, 10, 0, 0),
    )
    session = _FakeSession(task_types={"type-1": task_type})

    result = await task_type_service.update_task_type(
        session,
        "type-1",
        default_workflow_id=None,
        default_workflow_id_provided=True,
    )

    assert result.default_workflow_id is None
    assert result.updated_at > datetime(2026, 3, 20, 10, 0, 0)


@pytest.mark.asyncio
async def test_delete_task_type_rejects_if_tasks_still_use_it():
    task_type = TaskType(id="type-1", workspace_id="ws-1", name="Feature")
    task = Task(id="task-1", workspace_id="ws-1", workflow_id="wf-1", current_state_id="todo", task_type_id="type-1")
    session = _FakeSession(
        task_types={"type-1": task_type},
        tasks={"task-1": task},
        execute_results=[_FakeExecuteResult(items=[task])],
    )

    with pytest.raises(ValueError):
        await task_type_service.delete_task_type(session, "type-1")


@pytest.mark.asyncio
async def test_get_task_type_or_raise_rejects_missing_type():
    session = _FakeSession()

    with pytest.raises(ServiceNotFoundError):
        await task_type_service.get_task_type_or_raise(session, "missing")
