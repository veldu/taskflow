from alembic import context
from sqlalchemy import create_engine
from sqlmodel import SQLModel

from app.core.config import get_database_url
from app.db import models  # noqa: F401  (registra las tablas en el metadata)


def _run(connection) -> None:
    # SQLite no soporta la mayoría de ALTER TABLE: batch recrea la tabla.
    context.configure(
        connection=connection, target_metadata=SQLModel.metadata, render_as_batch=True
    )
    with context.begin_transaction():
        context.run_migrations()


connection = context.config.attributes.get("connection")
if connection is not None:
    _run(connection)
else:
    # Uso desde la CLI: `alembic revision --autogenerate -m "..."`
    with create_engine(
        get_database_url().replace("+aiosqlite", "")
    ).begin() as cli_connection:
        _run(cli_connection)
