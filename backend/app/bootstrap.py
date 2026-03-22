import logging

from sqlalchemy import text
from sqlmodel import SQLModel

logger = logging.getLogger(__name__)


async def ensure_database_ready(db_engine) -> None:
    async with db_engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)


async def ensure_sqlite_schema_compatibility(db_engine) -> None:
    async with db_engine.begin() as conn:
        result = await conn.execute(text("PRAGMA table_info('kanbantask')"))
        existing_columns = {row[1] for row in result.fetchall()}

        if "tags" not in existing_columns:
            await conn.execute(
                text("ALTER TABLE kanbantask ADD COLUMN tags JSON NOT NULL DEFAULT '[]'")
            )
            logger.info("Migración SQLite: añadida columna kanbantask.tags.")

        if "due_date" not in existing_columns:
            await conn.execute(text("ALTER TABLE kanbantask ADD COLUMN due_date DATE"))
            logger.info("Migración SQLite: añadida columna kanbantask.due_date.")


async def purge_archived_widgets(db_engine, retention_days: int = 7) -> int:
    async with db_engine.begin() as conn:
        result = await conn.execute(
            text(
                "DELETE FROM widget WHERE is_archived = 1 "
                "AND updated_at < datetime('now', :retention_window)"
            ),
            {"retention_window": f"-{retention_days} days"},
        )
        return result.rowcount or 0


async def warmup_model(llm_engine) -> None:
    try:
        logger.info("Warm-up: precargando modelo de IA...")
        await llm_engine.warmup()
        logger.info("Warm-up: modelo listo en memoria.")
    except Exception as exc:
        logger.warning(
            "Warm-up: fallo al precargar el modelo. La app seguirá arrancando. Motivo: %s",
            exc,
        )


async def run_startup_tasks(db_engine, llm_engine) -> None:
    logger.info("Iniciando conexión a la base de datos...")
    await ensure_database_ready(db_engine)
    await ensure_sqlite_schema_compatibility(db_engine)
    logger.info("Base de datos lista.")

    purged_count = await purge_archived_widgets(db_engine)
    if purged_count > 0:
        logger.info(
            "Auto-purge: %s widget(s) archivado(s) eliminados definitivamente (>7 días).",
            purged_count,
        )
    else:
        logger.info("Auto-purge: no hay widgets obsoletos que purgar.")

    await warmup_model(llm_engine)
