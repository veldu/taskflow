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
