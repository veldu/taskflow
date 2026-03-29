import logging
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker

from sqlalchemy import text
from sqlmodel import SQLModel, select

from app.db.models import KanbanTask, Task, Widget, Workspace
from app.services import kanban_service, workflow_service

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

        task_result = await conn.execute(text("PRAGMA table_info('task')"))
        task_columns = {row[1] for row in task_result.fetchall()}

        if "completed" not in task_columns:
            await conn.execute(
                text("ALTER TABLE task ADD COLUMN completed BOOLEAN NOT NULL DEFAULT 0")
            )
            logger.info("Migración SQLite: añadida columna task.completed.")

        if "estimate_minutes" not in task_columns:
            await conn.execute(text("ALTER TABLE task ADD COLUMN estimate_minutes INTEGER"))
            logger.info("Migración SQLite: añadida columna task.estimate_minutes.")

        if "tracked_minutes" not in task_columns:
            await conn.execute(
                text("ALTER TABLE task ADD COLUMN tracked_minutes INTEGER NOT NULL DEFAULT 0")
            )
            logger.info("Migración SQLite: añadida columna task.tracked_minutes.")

        if "task_type_id" not in task_columns:
            await conn.execute(text("ALTER TABLE task ADD COLUMN task_type_id TEXT"))
            logger.info("Migración SQLite: añadida columna task.task_type_id.")

        if "initiative_id" not in task_columns:
            await conn.execute(text("ALTER TABLE task ADD COLUMN initiative_id TEXT"))
            logger.info("Migración SQLite: añadida columna task.initiative_id.")


async def ensure_task_domain_compatibility(db_engine) -> None:
    async_session = sessionmaker(
        db_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with async_session() as session:
        workspaces_result = await session.execute(select(Workspace))
        workspaces = list(workspaces_result.scalars().all())

        for workspace in workspaces:
            await workflow_service.ensure_simple_tasks_workflow(session, workspace.id)

        widgets_result = await session.execute(
            select(Widget).where(Widget.type == "kanban")
        )
        boards = list(widgets_result.scalars().all())

        for board in boards:
            board_config = await kanban_service.sync_board_workflow(session, board)
            workflow_id = kanban_service.get_board_workflow_id(board)

            legacy_tasks_result = await session.execute(
                select(KanbanTask).where(KanbanTask.board_widget_id == str(board.id))
            )
            legacy_tasks = list(legacy_tasks_result.scalars().all())

            for legacy_task in legacy_tasks:
                existing_task = await session.get(Task, legacy_task.id)
                if existing_task is not None:
                    continue

                state_id = (
                    legacy_task.column_id
                    if legacy_task.column_id in board_config["columns"]
                    else board_config["columnOrder"][0]
                )
                session.add(
                    Task(
                        id=legacy_task.id,
                        workspace_id=legacy_task.workspace_id,
                        workflow_id=workflow_id,
                        current_state_id=state_id,
                        title=legacy_task.title,
                        description=legacy_task.description,
                        completed=False,
                        due_date=legacy_task.due_date,
                        tags=legacy_task.tags,
                        position=legacy_task.position,
                        created_at=legacy_task.created_at,
                        updated_at=legacy_task.updated_at,
                    )
                )

        await session.commit()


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
    await ensure_task_domain_compatibility(db_engine)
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
