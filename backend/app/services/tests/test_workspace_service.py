from datetime import datetime

import pytest

from app.db.models import Workflow, Workspace, Widget
from app.schemas.workspace import WorkspaceCreate
from app.schemas.workspace import WorkspaceUpdate
from app.services.service_errors import ServiceNotFoundError
from app.services import workspace_service


class _FakeScalarResult:
    def __init__(self, items=None, single=None):
        self._items = items or []
        self._single = single

    def all(self):
        return self._items

    def scalar_one_or_none(self):
        return self._single


class _FakeExecuteResult:
    def __init__(self, items=None, single=None):
        self._scalars = _FakeScalarResult(items=items, single=single)

    def scalars(self):
        return self._scalars

    def scalar_one_or_none(self):
        return self._scalars.scalar_one_or_none()


class _FakeSession:
    def __init__(self, *, workspaces=None, execute_results=None, workflows=None):
        self.workspaces = workspaces or {}
        self.workflows = workflows or {}
        self.query_results = list(execute_results or [])
        self.executed_statements = []
        self.added = []
        self.deleted = []
        self.commits = 0

    async def get(self, model, entity_id):
        if model is Workspace:
            return self.workspaces.get(entity_id)
        if model is Workflow:
            return self.workflows.get(entity_id)
        return None

    async def execute(self, statement):
        self.executed_statements.append(statement)
        if hasattr(statement, "column_descriptions"):
            return self.query_results.pop(0)
        return _FakeExecuteResult()

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Workspace):
            self.workspaces[instance.id] = instance
        if isinstance(instance, Workflow):
            self.workflows[instance.id] = instance

    async def commit(self):
        self.commits += 1

    async def delete(self, instance):
        self.deleted.append(instance)


def test_filter_archived_widgets_removes_soft_deleted_children():
    workspace = Workspace(
        id="ws-1",
        name="Main",
        widgets=[
            Widget(id="w-1", workspace_id="ws-1", type="notes", name="A", is_archived=False),
            Widget(id="w-2", workspace_id="ws-1", type="notes", name="B", is_archived=True),
        ],
    )

    filtered = workspace_service.filter_archived_widgets([workspace])

    assert len(filtered[0].widgets) == 1
    assert filtered[0].widgets[0].id == "w-1"


@pytest.mark.asyncio
async def test_update_workspace_updates_fields_and_reloads_with_widgets():
    workspace = Workspace(id="ws-1", name="Old", is_pinned=False, updated_at=datetime(2026, 3, 20))
    reloaded = Workspace(id="ws-1", name="New", is_pinned=True, widgets=[])
    session = _FakeSession(
        workspaces={"ws-1": workspace},
        execute_results=[_FakeExecuteResult(single=reloaded)],
    )

    result = await workspace_service.update_workspace(
        session,
        "ws-1",
        WorkspaceUpdate(name="New", is_pinned=True),
    )

    assert result.name == "New"
    assert workspace.name == "New"
    assert workspace.is_pinned is True
    assert session.commits == 1


@pytest.mark.asyncio
async def test_get_workspace_or_raise_with_widgets_raises_when_missing():
    session = _FakeSession(execute_results=[_FakeExecuteResult(single=None)])

    with pytest.raises(ServiceNotFoundError):
        await workspace_service.get_workspace_or_raise(session, "missing", include_widgets=True)


@pytest.mark.asyncio
async def test_delete_workspace_returns_success_message():
    workspace = Workspace(id="ws-1", name="Main")
    session = _FakeSession(
        workspaces={"ws-1": workspace},
        execute_results=[_FakeExecuteResult(items=["wf-1", "wf-2"])],
    )

    result = await workspace_service.delete_workspace(session, "ws-1")

    assert result == {"status": "success", "message": "Workspace ws-1 eliminado correctamente"}
    assert session.deleted == [workspace]
    assert session.commits == 1
    assert len(session.executed_statements) == 11 + 3


@pytest.mark.asyncio
async def test_create_workspace_ensures_simple_tasks_workflow(monkeypatch):
    created_workflow_ids = []
    reloaded = Workspace(id="ws-1", name="Main", widgets=[])
    session = _FakeSession(execute_results=[_FakeExecuteResult(single=reloaded)])

    async def fake_ensure_simple_tasks_workflow(current_session, workspace_id):
        created_workflow_ids.append((current_session, workspace_id))
        return Workflow(id=f"{workspace_id}::simple-tasks", workspace_id=workspace_id, name="Simple Tasks")

    monkeypatch.setattr(workspace_service.workflow_service, "ensure_simple_tasks_workflow", fake_ensure_simple_tasks_workflow)

    result = await workspace_service.create_workspace(
        session,
        WorkspaceCreate(name="Main", description=None),
    )

    assert result is reloaded
    assert session.commits == 1
    assert len(created_workflow_ids) == 1
    assert created_workflow_ids[0][0] is session
    assert created_workflow_ids[0][1]
