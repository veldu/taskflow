"""Pruebas de extremo a extremo contra una SQLite temporal, nunca contra taskflow.db."""
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlmodel import select

import main
from app.db.database import get_session
from app.db.models import KanbanTask, TaskScheduleBlock, TaskTimeEntry, Widget
from app.features.orchestrator import service as orchestrator_service
from app.llm.errors import CloudProviderRequestError

LOCAL_URL = "http://localhost:8000"
APP_ORIGIN = {"Origin": "http://localhost:5173"}
FOREIGN_ORIGIN = {"Origin": "https://evil.example"}


@pytest.fixture
def db(tmp_path, monkeypatch):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _get_test_session():
        async with session_factory() as session:
            yield session

    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.setitem(main.app.dependency_overrides, get_session, _get_test_session)
    return session_factory


@pytest.fixture
def client(db):
    with TestClient(main.app, base_url=LOCAL_URL) as test_client:
        yield test_client


def _create_workspace(client) -> str:
    return client.post("/api/workspaces/", json={"name": "Test"}).json()["id"]


def test_app_origin_is_allowed(client):
    response = client.get("/api/workspaces/", headers=APP_ORIGIN)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == APP_ORIGIN["Origin"]


def test_foreign_origin_cannot_reach_the_api(client):
    preflight = client.options(
        "/api/settings/ai",
        headers={**FOREIGN_ORIGIN, "Access-Control-Request-Method": "PUT"},
    )
    write = client.post("/api/workspaces/", json={"name": "Hacked"}, headers=FOREIGN_ORIGIN)

    assert preflight.status_code == 403
    assert write.status_code == 403
    assert "access-control-allow-origin" not in write.headers
    assert client.get("/api/workspaces/").json() == []


def test_foreign_host_is_rejected(client):
    assert client.get("/api/workspaces/", headers={"Host": "evil.example"}).status_code == 400


def test_invalid_kanban_is_not_persisted(client):
    workspace_id = _create_workspace(client)

    response = client.post(
        "/api/widgets/",
        json={"workspace_id": workspace_id, "type": "kanban", "name": "Roto", "config": {}, "layout": {}},
    )

    assert response.status_code == 400
    assert client.get(f"/api/workspaces/{workspace_id}").json()["widgets"] == []


def test_valid_kanban_is_created_with_its_workflow(client):
    workspace_id = _create_workspace(client)

    response = client.post(
        "/api/widgets/",
        json={
            "workspace_id": workspace_id,
            "type": "kanban",
            "name": "Board",
            "config": {"columnOrder": ["todo"], "columns": {"todo": {"title": "Todo"}}},
            "layout": {},
        },
    )

    assert response.status_code == 200
    workflow_ids = {workflow["id"] for workflow in client.get(f"/api/workflows/workspaces/{workspace_id}").json()["workflows"]}
    assert response.json()["config"]["workflowId"] in workflow_ids


def test_startup_survives_a_corrupt_kanban(db):
    async def _insert_corrupt_board(workspace_id):
        async with db() as session:
            session.add(Widget(workspace_id=workspace_id, type="kanban", name="Roto", config={}, layout={}))
            await session.commit()

    with TestClient(main.app, base_url=LOCAL_URL) as client:
        client.portal.call(_insert_corrupt_board, _create_workspace(client))

    with TestClient(main.app, base_url=LOCAL_URL) as client:
        assert len(client.get("/api/workspaces/").json()) == 1


def test_deleting_a_task_removes_its_time_entries_and_blocks(client, db):
    workspace_id = _create_workspace(client)
    task_id = client.post(f"/api/tasks/workspaces/{workspace_id}", json={"title": "Tarea"}).json()["id"]
    now = datetime(2026, 1, 1, 9)

    async def _add_time():
        async with db() as session:
            session.add(TaskTimeEntry(workspace_id=workspace_id, task_id=task_id, started_at=now, ended_at=now + timedelta(hours=1)))
            session.add(TaskScheduleBlock(workspace_id=workspace_id, task_id=task_id, starts_at=now, ends_at=now + timedelta(hours=1)))
            await session.commit()

    async def _count(model):
        async with db() as session:
            return (await session.execute(select(func.count()).select_from(model))).scalar_one()

    client.portal.call(_add_time)
    assert client.portal.call(_count, TaskTimeEntry) == 1

    assert client.delete(f"/api/kanban/tasks/{task_id}").status_code == 200
    assert client.portal.call(_count, TaskTimeEntry) == 0
    assert client.portal.call(_count, TaskScheduleBlock) == 0


def test_ai_provider_error_reaches_the_client(client, monkeypatch):
    calls = []

    async def _failing_generate(*_args, **_kwargs):
        calls.append(1)
        raise CloudProviderRequestError("401 Unauthorized")

    monkeypatch.setattr(orchestrator_service.llm_service, "generate", _failing_generate)

    response = client.post("/api/ai_input/", json={"prompt": "hola", "workspace_id": _create_workspace(client)})

    assert response.status_code == 502
    assert response.json()["code"] == "cloud_provider_error"
    assert len(calls) == 1


def test_deleted_legacy_kanban_task_does_not_come_back(db):
    async def _insert_legacy_task(workspace_id):
        async with db() as session:
            board = Widget(
                workspace_id=workspace_id,
                type="kanban",
                name="Board",
                config={"columnOrder": ["todo"], "columns": {"todo": {"title": "Todo"}}},
                layout={},
            )
            session.add(board)
            await session.flush()
            session.add(KanbanTask(workspace_id=workspace_id, board_widget_id=board.id, column_id="todo", title="Antigua"))
            await session.commit()

    with TestClient(main.app, base_url=LOCAL_URL) as client:
        workspace_id = _create_workspace(client)
        client.portal.call(_insert_legacy_task, workspace_id)

    tasks_url = f"/api/tasks/workspaces/{workspace_id}"
    with TestClient(main.app, base_url=LOCAL_URL) as client:
        [task] = client.get(tasks_url).json()["tasks"]
        assert task["title"] == "Antigua"
        client.delete(f"/api/kanban/tasks/{task['id']}")

    with TestClient(main.app, base_url=LOCAL_URL) as client:
        assert client.get(tasks_url).json()["tasks"] == []


def test_listing_tasks_does_not_query_once_per_task(client, db):
    workspace_id = _create_workspace(client)
    tasks_url = f"/api/tasks/workspaces/{workspace_id}"
    statements = []

    def _count_statement(_connection, _cursor, statement, *_args):
        statements.append(statement)

    def _count_queries():
        statements.clear()
        assert client.get(tasks_url).status_code == 200
        return len(statements)

    event.listen(db.kw["bind"].sync_engine, "before_cursor_execute", _count_statement)
    client.post(tasks_url, json={"title": "Una"})
    queries_with_one_task = _count_queries()
    for index in range(5):
        client.post(tasks_url, json={"title": str(index)})

    assert _count_queries() == queries_with_one_task


def _overlaps(first, second) -> bool:
    return (
        first["x"] < second["x"] + second["w"]
        and second["x"] < first["x"] + first["w"]
        and first["y"] < second["y"] + second["h"]
        and second["y"] < first["y"] + first["h"]
    )


def test_every_template_builds_a_workspace_without_overlapping_widgets(client):
    templates = client.get("/api/workspace-templates/").json()

    assert len(templates) >= 3
    for template in templates:
        response = client.post(f"/api/workspace-templates/{template['id']}/workspaces")

        assert response.status_code == 200, response.text
        widgets = response.json()["widgets"]
        assert sorted(widget["type"] for widget in widgets) == sorted(template["widget_types"])
        layouts = [widget["layout"] for widget in widgets]
        assert not any(_overlaps(a, b) for i, a in enumerate(layouts) for b in layouts[i + 1:]), template["id"]
    assert len(client.get("/api/workspaces/").json()) == len(templates)


def test_unknown_template_is_a_404(client):
    assert client.post("/api/workspace-templates/nope/workspaces").status_code == 404


def test_exported_workspace_can_be_imported_as_an_independent_copy(client, db):
    original = client.post("/api/workspace-templates/software-project/workspaces").json()
    workspace_id = original["id"]
    task = client.post(f"/api/tasks/workspaces/{workspace_id}", json={"title": "done"}).json()
    note = next(widget for widget in original["widgets"] if widget["type"] == "notes")
    link = f'<p><span data-target-id="{task["id"]}">done</span></p><script>alert(1)</script>'
    now = datetime(2026, 1, 1, 9)

    async def _prepare():
        async with db() as session:
            (await session.get(Widget, note["id"])).config = {"content": link, "content_format": "html"}
            session.add(TaskTimeEntry(workspace_id=workspace_id, task_id=task["id"], started_at=now, ended_at=now + timedelta(hours=1)))
            session.add(TaskTimeEntry(workspace_id=workspace_id, task_id=task["id"], started_at=now + timedelta(hours=2)))
            await session.commit()

    client.portal.call(_prepare)
    exported = client.get(f"/api/workspaces/{workspace_id}/export").json()
    response = client.post("/api/workspaces/import", json=exported)

    assert response.status_code == 200, response.text
    copy = response.json()
    tasks = client.get(f"/api/tasks/workspaces/{workspace_id}").json()["tasks"]
    copied_tasks = client.get(f"/api/tasks/workspaces/{copy['id']}").json()["tasks"]
    copied_task = next(item for item in copied_tasks if item["title"] == "done")
    copied_board = next(widget for widget in copy["widgets"] if widget["type"] == "kanban")
    copied_list = next(widget for widget in copy["widgets"] if widget["type"] == "task_list")
    copied_note = next(widget for widget in copy["widgets"] if widget["type"] == "notes")

    assert sorted(item["title"] for item in copied_tasks) == sorted(item["title"] for item in tasks)
    assert not {item["id"] for item in copied_tasks} & {item["id"] for item in tasks}
    assert copied_task["tracked_minutes"] == 60
    assert copied_list["config"]["filters"]["workflowIds"] == [copied_board["config"]["workflowId"]]
    assert copied_note["config"]["content"] == f'<p><span data-target-id="{copied_task["id"]}">done</span></p>'

    # Borrar la copia no toca el original.
    assert client.delete(f"/api/workspaces/{copy['id']}").status_code == 200
    assert len(client.get(f"/api/tasks/workspaces/{workspace_id}").json()["tasks"]) == len(tasks)


def test_short_legacy_state_ids_do_not_alter_user_text(client):
    workspace_id = _create_workspace(client)
    client.post(
        "/api/widgets/",
        json={
            "workspace_id": workspace_id,
            "type": "kanban",
            "name": "done",
            "config": {"columnOrder": ["done"], "columns": {"done": {"title": "done", "kind": "done"}}},
            "layout": {},
        },
    )

    exported = client.get(f"/api/workspaces/{workspace_id}/export").json()
    board = client.post("/api/workspaces/import", json=exported).json()["widgets"][0]

    column_id = board["config"]["columnOrder"][0]
    column = board["config"]["columns"][column_id]
    assert column_id != "done"
    assert (board["name"], column["id"], column["title"], column["kind"]) == ("done", column_id, "done", "done")


@pytest.mark.parametrize("damage", ["format", "version", "tables", "orphan"])
def test_damaged_import_is_rejected_and_nothing_is_saved(client, damage):
    workspace_id = client.post("/api/workspace-templates/software-project/workspaces").json()["id"]
    exported = client.get(f"/api/workspaces/{workspace_id}/export").json()
    if damage == "orphan":
        exported["tables"]["workflows"] = []
    else:
        exported.pop(damage)

    response = client.post("/api/workspaces/import", json=exported)

    assert response.status_code == 400
    assert len(client.get("/api/workspaces/").json()) == 1
