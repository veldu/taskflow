from datetime import datetime

import pytest

from app.db.models import Widget
from app.schemas.widget import WidgetCreate
from app.services.service_errors import ServiceNotFoundError
from app.services import widget_service


class _FakeSession:
    def __init__(self, widgets=None):
        self.widgets = widgets or {}
        self.added = []
        self.deleted = []
        self.commits = 0
        self.refreshes = []

    async def get(self, model, entity_id):
        return self.widgets.get(entity_id)

    def add(self, instance):
        self.added.append(instance)
        if isinstance(instance, Widget):
            self.widgets[instance.id] = instance

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        self.refreshes.append(instance)

    async def delete(self, instance):
        self.deleted.append(instance)


@pytest.mark.asyncio
async def test_create_widget_persists_and_returns_widget():
    session = _FakeSession()

    widget = await widget_service.create_widget(
        session,
        WidgetCreate(
            name="Inbox",
            type="notes",
            workspace_id="ws-1",
            config={"content": ""},
            layout={"x": 10},
        ),
    )

    assert widget.name == "Inbox"
    assert widget.workspace_id == "ws-1"
    assert session.commits == 1
    assert session.refreshes == [widget]


@pytest.mark.asyncio
async def test_update_widget_layout_merges_existing_json():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={},
        layout={"x": 10, "y": 20},
        updated_at=datetime(2026, 3, 20, 9, 0, 0),
    )
    session = _FakeSession({"widget-1": widget})

    result = await widget_service.update_widget_layout(session, "widget-1", {"y": 50, "w": 100})

    assert result == {
        "status": "success",
        "widget_id": "widget-1",
        "new_layout": {"x": 10, "y": 50, "w": 100},
    }
    assert session.commits == 1
    assert widget.updated_at > datetime(2026, 3, 20, 9, 0, 0)


@pytest.mark.asyncio
async def test_update_widget_config_touches_updated_at():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "old"},
        layout={"x": 10},
        updated_at=datetime(2026, 3, 20, 9, 0, 0),
    )
    session = _FakeSession({"widget-1": widget})

    result = await widget_service.update_widget_config(session, "widget-1", {"content": "new"})

    assert result.config == {"content": "new"}
    assert widget.updated_at > datetime(2026, 3, 20, 9, 0, 0)
    assert session.refreshes == [widget]


@pytest.mark.asyncio
async def test_update_widget_config_sanitizes_notes_html():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "<p>old</p>"},
        layout={"x": 10},
        updated_at=datetime(2026, 3, 20, 9, 0, 0),
    )
    session = _FakeSession({"widget-1": widget})

    result = await widget_service.update_widget_config(
        session,
        "widget-1",
        {
            "content": '<p onclick="alert(1)">Hi</p><script>alert(2)</script><a href="javascript:alert(3)">link</a>',
        },
    )

    assert result.config == {"content": "<p>Hi</p><a>link</a>"}


@pytest.mark.asyncio
async def test_update_widget_config_preserves_internal_reference_chip_markup():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "<p>old</p>"},
        layout={"x": 10},
    )
    session = _FakeSession({"widget-1": widget})

    content = (
        '<p>Hello '
        '<span '
        'data-internal-reference-chip="true" '
        'data-target-kind="widget" '
        'data-target-id="widget-2" '
        'data-workspace-id="ws-1" '
        'data-label-snapshot="My Note" '
        'data-type-snapshot="Notes" '
        'data-widget-type-snapshot="notes" '
        'contenteditable="false"'
        '>My Note</span>'
        '</p>'
    )

    result = await widget_service.update_widget_config(
        session,
        "widget-1",
        {
          "content": content,
        },
    )

    assert 'data-internal-reference-chip="true"' in result.config["content"]
    assert 'data-target-kind="widget"' in result.config["content"]
    assert 'data-target-id="widget-2"' in result.config["content"]
    assert 'data-workspace-id="ws-1"' in result.config["content"]
    assert '>My Note</span>' in result.config["content"]


@pytest.mark.asyncio
async def test_create_widget_sanitizes_notes_html():
    session = _FakeSession()

    widget = await widget_service.create_widget(
        session,
        WidgetCreate(
            name="Inbox",
            type="notes",
            workspace_id="ws-1",
            config={"content": '<h1>Title</h1><iframe src="https://evil.test"></iframe>'},
            layout={"x": 10},
        ),
    )

    assert widget.config == {"content": "<h1>Title</h1>"}


@pytest.mark.asyncio
async def test_update_widget_config_syncs_kanban_workflow(monkeypatch):
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={"columnOrder": ["todo"], "columns": {"todo": {"id": "todo", "title": "Todo"}}},
        layout={"x": 10},
    )
    session = _FakeSession({"widget-1": widget})
    calls = []

    async def fake_sync_board_workflow(_session, _widget, *, commit=False):
        calls.append((_widget.id, commit))
        return _widget.config

    monkeypatch.setattr(widget_service.kanban_service, "sync_board_workflow", fake_sync_board_workflow)

    await widget_service.update_widget_config(session, "widget-1", widget.config)

    assert calls == [("widget-1", False)]


@pytest.mark.asyncio
async def test_update_widget_name_updates_widget_and_touches_timestamp():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "old"},
        layout={"x": 10},
        updated_at=datetime(2026, 3, 20, 9, 0, 0),
    )
    session = _FakeSession({"widget-1": widget})

    result = await widget_service.update_widget_name(session, "widget-1", "Ideas")

    assert result.name == "Ideas"
    assert widget.updated_at > datetime(2026, 3, 20, 9, 0, 0)
    assert session.refreshes == [widget]


@pytest.mark.asyncio
async def test_update_widget_layout_clears_minimized_at_when_widget_is_restored():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "old"},
        layout={"x": 10, "minimized": True, "minimizedAt": "2026-03-20T09:00:00Z"},
        updated_at=datetime(2026, 3, 20, 9, 0, 0),
    )
    session = _FakeSession({"widget-1": widget})

    result = await widget_service.update_widget_layout(session, "widget-1", {"minimized": False})

    assert result["new_layout"]["minimized"] is False
    assert result["new_layout"]["minimizedAt"] is None


@pytest.mark.asyncio
async def test_restore_widget_returns_payload():
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="notes",
        name="Inbox",
        config={"content": "hola"},
        layout={"x": 10},
        is_archived=True,
        updated_at=datetime(2026, 3, 20, 9, 0, 0),
    )
    session = _FakeSession({"widget-1": widget})

    result = await widget_service.restore_widget(session, "widget-1")

    assert result["status"] == "success"
    assert result["widget"]["id"] == "widget-1"
    assert widget.is_archived is False
    assert widget.updated_at > datetime(2026, 3, 20, 9, 0, 0)


@pytest.mark.asyncio
async def test_get_widget_or_raise_raises_when_missing():
    session = _FakeSession()

    with pytest.raises(ServiceNotFoundError):
        await widget_service.get_widget_or_raise(session, "missing")


@pytest.mark.asyncio
async def test_archive_kanban_widget_archives_without_touching_workflow(monkeypatch):
    widget = Widget(
        id="widget-1",
        workspace_id="ws-1",
        type="kanban",
        name="Board",
        config={"columnOrder": ["todo"], "columns": {"todo": {"id": "todo", "title": "Todo"}}},
        layout={"x": 10},
    )
    session = _FakeSession({"widget-1": widget})
    sync_calls = []

    async def fake_sync_board_workflow(_session, board, commit=False):
        sync_calls.append((board.id, commit))
        return board.config

    monkeypatch.setattr(widget_service.kanban_service, "sync_board_workflow", fake_sync_board_workflow)

    result = await widget_service.archive_widget(session, "widget-1")

    assert sync_calls == []
    assert widget.is_archived is True
    assert session.commits == 1
