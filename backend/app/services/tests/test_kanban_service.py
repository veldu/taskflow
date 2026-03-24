from app.services import kanban_service
import pytest


class _FakeScalarResult:
    def __init__(self, items=None):
        self._items = items or []

    def all(self):
        return self._items


class _FakeExecuteResult:
    def __init__(self, items=None):
        self._scalars = _FakeScalarResult(items=items)

    def scalars(self):
        return self._scalars


class _FakeSession:
    def __init__(self, task):
        self.task = task
        self.deleted = []
        self.commits = 0

    async def get(self, model, entity_id):
        return self.task if entity_id == self.task.id else None

    async def execute(self, statement):
        return _FakeExecuteResult(items=[])

    def add(self, instance):
        return None

    async def delete(self, instance):
        self.deleted.append(instance)

    async def commit(self):
        self.commits += 1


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

    assert config["version"] == 5
    assert config["workflowId"] is None
    assert config["completionMode"] == "manual"
    assert config["columnOrder"] == ["col-1"]
    assert config["columns"]["col-1"]["title"] == "Todo"
    assert config["columns"]["col-1"]["color"] == "#94a3b8"
    assert config["columns"]["col-1"]["kind"] == "pending"
    assert [tag["label"] for tag in config["tagCatalog"]] == ["Urgente", "Backend"]
    assert config["tagCatalog"][1]["color"] == "#38bdf8"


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
