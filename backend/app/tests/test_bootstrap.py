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
        ]
    )

    await bootstrap.ensure_sqlite_schema_compatibility(_FakeEngine(connection))

    executed_sql = [sql for sql, _ in connection.executed]
    assert executed_sql[0] == "PRAGMA table_info('kanbantask')"
    assert executed_sql[1] == "ALTER TABLE kanbantask ADD COLUMN due_date DATE"
    assert executed_sql[2] == "PRAGMA table_info('task')"
    assert executed_sql[3] == "ALTER TABLE task ADD COLUMN completed BOOLEAN NOT NULL DEFAULT 0"
    assert executed_sql[4] == "ALTER TABLE task ADD COLUMN estimate_minutes INTEGER"
    assert executed_sql[5] == "ALTER TABLE task ADD COLUMN tracked_minutes INTEGER NOT NULL DEFAULT 0"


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

    async def fake_ensure_task_domain_compatibility(db_engine):
        calls.append(("task_domain", db_engine))

    async def fake_warmup_model(llm_engine):
        calls.append(("warmup", llm_engine))

    monkeypatch.setattr(bootstrap, "ensure_database_ready", fake_ensure_database_ready)
    monkeypatch.setattr(bootstrap, "ensure_sqlite_schema_compatibility", fake_ensure_sqlite_schema_compatibility)
    monkeypatch.setattr(bootstrap, "ensure_task_domain_compatibility", fake_ensure_task_domain_compatibility)
    monkeypatch.setattr(bootstrap, "purge_archived_widgets", fake_purge_archived_widgets)
    monkeypatch.setattr(bootstrap, "warmup_model", fake_warmup_model)

    await bootstrap.run_startup_tasks("db", "llm")

    assert calls == [
        ("db_ready", "db"),
        ("schema", "db"),
        ("task_domain", "db"),
        ("purge", "db", 7),
        ("warmup", "llm"),
    ]
