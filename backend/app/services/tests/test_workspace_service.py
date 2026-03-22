from datetime import datetime

import pytest

from app.db.models import Workspace, Widget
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
    def __init__(self, *, workspaces=None, execute_results=None):
        self.workspaces = workspaces or {}
        self.execute_results = list(execute_results or [])
        self.added = []
        self.deleted = []
        self.commits = 0

    async def get(self, model, entity_id):
        return self.workspaces.get(entity_id)

    async def execute(self, statement):
        return self.execute_results.pop(0)

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Workspace):
            self.workspaces[instance.id] = instance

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
    session = _FakeSession(workspaces={"ws-1": workspace})

    result = await workspace_service.delete_workspace(session, "ws-1")

    assert result == {"status": "success", "message": "Workspace ws-1 eliminado correctamente"}
    assert session.deleted == [workspace]
    assert session.commits == 1
