import sqlite3
from contextlib import closing

from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine
from sqlmodel import SQLModel

from app.db import (
    models,  # noqa: F401
    schema,
)


def _query(path, sql):
    with closing(sqlite3.connect(path)) as connection, connection:
        return connection.execute(sql).fetchall()


def test_migrations_match_the_models(tmp_path):
    database = tmp_path / "taskflow.db"

    assert schema.upgrade_database(database) is None

    engine = create_engine(f"sqlite:///{database}")
    with engine.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), SQLModel.metadata) == []
    engine.dispose()


def test_database_without_versions_is_adopted_with_its_data(tmp_path):
    database = tmp_path / "taskflow.db"
    _query(
        database,
        "CREATE TABLE task (id VARCHAR PRIMARY KEY, workspace_id VARCHAR, workflow_id VARCHAR, "
        "current_state_id VARCHAR, title VARCHAR, due_date DATE, position INTEGER)",
    )
    _query(database, "INSERT INTO task (id, title) VALUES ('t1', 'Antigua')")

    backup = schema.upgrade_database(database)

    assert _query(database, "SELECT title, completed, tracked_minutes FROM task") == [("Antigua", 0, 0)]
    assert _query(database, "SELECT version_num FROM alembic_version") == [("0001",)]
    assert _query(backup, "SELECT title FROM task") == [("Antigua",)]


def test_backups_are_daily_and_rotate(tmp_path):
    database = tmp_path / "taskflow.db"
    schema.upgrade_database(database)

    assert schema.upgrade_database(database) is not None
    assert schema.upgrade_database(database) is None

    for _ in range(schema.MAX_BACKUPS + 2):
        newest = schema.create_backup(database)
    backups = sorted((tmp_path / "backups").glob("*.db"))
    assert len(backups) == schema.MAX_BACKUPS
    assert backups[-1] == newest
