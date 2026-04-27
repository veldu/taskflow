import pytest

from app import bootstrap


class _FakeResult:
    def __init__(self, *, rows=None, rowcount=0):
        self._rows = rows or []
        self.rowcount = rowcount

    def fetchall(self):
        return self._rows


class _FakeConnection:
    def __init__(self, execute_results):
        self.execute_results = list(execute_results)
        self.executed = []
        self.run_sync_calls = 0

    async def execute(self, statement, params=None):
        self.executed.append((str(statement), params))
        return self.execute_results.pop(0)

    async def run_sync(self, fn):
        self.run_sync_calls += 1
        return fn


class _FakeBegin:
    def __init__(self, connection):
        self.connection = connection

    async def __aenter__(self):
        return self.connection

    async def __aexit__(self, exc_type, exc, tb):
        return False


class _FakeEngine:
    def __init__(self, connection):
        self.connection = connection

    def begin(self):
        return _FakeBegin(self.connection)


@pytest.mark.asyncio
async def test_ensure_sqlite_schema_compatibility_only_adds_missing_columns():
    connection = _FakeConnection(
        [
            _FakeResult(rows=[(0, "id"), (1, "tags")]),
            _FakeResult(rows=[(0, "id"), (1, "workspace_id")]),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
            _FakeResult(),
        ]
    )

    await bootstrap.ensure_sqlite_schema_compatibility(_FakeEngine(connection))

    executed_sql = [sql for sql, _ in connection.executed]
    assert executed_sql[0] == "PRAGMA table_info('kanbantask')"
    assert executed_sql[1] == "ALTER TABLE kanbantask ADD COLUMN due_date DATE"
    assert executed_sql[2] == "PRAGMA table_info('task')"
    assert executed_sql[3] == "ALTER TABLE task ADD COLUMN completed BOOLEAN NOT NULL DEFAULT 0"
    assert executed_sql[4] == "ALTER TABLE task ADD COLUMN completed_at DATETIME"
    assert executed_sql[5] == "ALTER TABLE task ADD COLUMN estimate_minutes INTEGER"
    assert executed_sql[6] == "ALTER TABLE task ADD COLUMN tracked_minutes INTEGER NOT NULL DEFAULT 0"
    assert executed_sql[7] == "ALTER TABLE task ADD COLUMN task_type_id TEXT"
    assert executed_sql[8] == "ALTER TABLE task ADD COLUMN initiative_id TEXT"


@pytest.mark.asyncio
async def test_purge_archived_widgets_uses_retention_window():
    connection = _FakeConnection([_FakeResult(rowcount=3)])

    purged = await bootstrap.purge_archived_widgets(_FakeEngine(connection), retention_days=10)

    assert purged == 3
    assert connection.executed[0][1] == {"retention_window": "-10 days"}


@pytest.mark.asyncio
async def test_run_startup_tasks_executes_pipeline_in_order(monkeypatch):
    calls = []

    async def fake_ensure_database_ready(db_engine):
        calls.append(("db_ready", db_engine))

    async def fake_ensure_sqlite_schema_compatibility(db_engine):
        calls.append(("schema", db_engine))

    async def fake_purge_archived_widgets(db_engine, retention_days=7):
        calls.append(("purge", db_engine, retention_days))
        return 2

    async def fake_purge_old_chat_history(db_engine, keep_per_workspace=50):
        calls.append(("purge_history", db_engine, keep_per_workspace))
        return 0

    async def fake_ensure_task_domain_compatibility(db_engine):
        calls.append(("task_domain", db_engine))

    async def fake_cleanup_orphan_workspace_domain_rows(db_engine):
        calls.append(("cleanup_orphans", db_engine))

    monkeypatch.setattr(bootstrap, "ensure_database_ready", fake_ensure_database_ready)
    monkeypatch.setattr(bootstrap, "ensure_sqlite_schema_compatibility", fake_ensure_sqlite_schema_compatibility)
    monkeypatch.setattr(bootstrap, "cleanup_orphan_workspace_domain_rows", fake_cleanup_orphan_workspace_domain_rows)
    monkeypatch.setattr(bootstrap, "ensure_task_domain_compatibility", fake_ensure_task_domain_compatibility)
    monkeypatch.setattr(bootstrap, "purge_archived_widgets", fake_purge_archived_widgets)
    monkeypatch.setattr(bootstrap, "purge_old_chat_history", fake_purge_old_chat_history)

    await bootstrap.run_startup_tasks("db")

    assert calls == [
        ("db_ready", "db"),
        ("schema", "db"),
        ("cleanup_orphans", "db"),
        ("task_domain", "db"),
        ("purge", "db", 7),
        ("purge_history", "db", 50),
    ]


@pytest.mark.asyncio
async def test_cleanup_orphan_workspace_domain_rows_runs_all_cleanup_statements():
    connection = _FakeConnection([_FakeResult(rowcount=0) for _ in range(14)])

    await bootstrap.cleanup_orphan_workspace_domain_rows(_FakeEngine(connection))

    executed_sql = [sql for sql, _ in connection.executed]
    assert len(executed_sql) == 14
    assert executed_sql[0].startswith("DELETE FROM tasktimeentry")
    assert executed_sql[-1].startswith("DELETE FROM workflow ")


@pytest.mark.asyncio
async def test_ensure_task_domain_compatibility_ensures_simple_tasks_for_existing_workspaces(monkeypatch):
    ensured_workspace_ids = []
    synced_boards = []

    class _FakeScalarResult:
        def __init__(self, items):
            self._items = items

        def all(self):
            return self._items

    class _FakeExecuteResultCompat:
        def __init__(self, items):
            self._scalars = _FakeScalarResult(items)

        def scalars(self):
            return self._scalars

    class _FakeSessionCompat:
        def __init__(self):
            self.commits = 0
            self.added = []

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def execute(self, statement):
            sql = str(statement)
            if "FROM workspace" in sql:
                return _FakeExecuteResultCompat([type("WorkspaceRow", (), {"id": "ws-1"})()])
            if "FROM widget" in sql:
                return _FakeExecuteResultCompat([])
            if "FROM kanbantask" in sql:
                return _FakeExecuteResultCompat([])
            return _FakeExecuteResultCompat([])

        async def get(self, model, entity_id):
            return None

        def add(self, instance):
            self.added.append(instance)

        async def commit(self):
            self.commits += 1

    class _FakeSessionFactory:
        def __call__(self, *args, **kwargs):
            return _FakeSessionCompat()

    async def fake_ensure_simple_tasks_workflow(session, workspace_id):
        ensured_workspace_ids.append(workspace_id)

    async def fake_sync_board_workflow(session, board):
        synced_boards.append(board)
        return {"columns": {}, "columnOrder": []}

    monkeypatch.setattr(bootstrap, "sessionmaker", lambda *args, **kwargs: _FakeSessionFactory())
    monkeypatch.setattr(bootstrap.workflow_service, "ensure_simple_tasks_workflow", fake_ensure_simple_tasks_workflow)
    monkeypatch.setattr(bootstrap.kanban_service, "sync_board_workflow", fake_sync_board_workflow)

    await bootstrap.ensure_task_domain_compatibility("db")

    assert ensured_workspace_ids == ["ws-1"]
    assert synced_boards == []


@pytest.mark.asyncio
async def test_ensure_task_domain_compatibility_cleans_archived_kanban_workflows(monkeypatch):
    synced_boards = []

    class _FakeScalarResult:
        def __init__(self, items):
            self._items = items

        def all(self):
            return self._items

    class _FakeExecuteResultCompat:
        def __init__(self, items):
            self._scalars = _FakeScalarResult(items)

        def scalars(self):
            return self._scalars

    class _FakeSessionCompat:
        def __init__(self):
            self.commits = 0

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def execute(self, statement):
            sql = str(statement)
            if "FROM workspace" in sql:
                return _FakeExecuteResultCompat([])
            if "FROM widget" in sql:
                return _FakeExecuteResultCompat([
                    type("BoardRow", (), {"id": "board-1", "type": "kanban", "is_archived": True})()
                ])
            return _FakeExecuteResultCompat([])

        async def get(self, model, entity_id):
            return None

        def add(self, instance):
            return None

        async def commit(self):
            self.commits += 1

    class _FakeSessionFactory:
        def __call__(self, *args, **kwargs):
            return _FakeSessionCompat()

    async def fake_sync_board_workflow(session, board, commit=False):
        synced_boards.append((board.id, commit))
        board.config = {
            "workflowId": "wf-1",
            "columnOrder": ["todo"],
            "columns": {"todo": {"id": "todo", "title": "Todo", "kind": "pending", "color": "#64748b"}},
            "completionMode": "manual",
            "taskTypeIds": [],
            "tagCatalog": [],
        }
        return board.config

    monkeypatch.setattr(bootstrap, "sessionmaker", lambda *args, **kwargs: _FakeSessionFactory())
    monkeypatch.setattr(bootstrap.kanban_service, "sync_board_workflow", fake_sync_board_workflow)

    await bootstrap.ensure_task_domain_compatibility("db")

    assert synced_boards == [("board-1", False)]
