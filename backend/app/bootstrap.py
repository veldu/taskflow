import asyncio
import logging
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker
from sqlmodel import select

from app.db.models import KanbanTask, Task, Widget, Workspace
from app.db.schema import upgrade_database
from app.services import kanban_service, workflow_service

logger = logging.getLogger(__name__)


async def ensure_schema(db_engine) -> None:
    await asyncio.to_thread(upgrade_database, Path(db_engine.url.database))


async def cleanup_orphan_workspace_domain_rows(db_engine) -> None:
    cleanup_statements = (
        "DELETE FROM tasktimeentry WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = tasktimeentry.workspace_id)",
        "DELETE FROM taskscheduleblock WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = taskscheduleblock.workspace_id)",
        "DELETE FROM task WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = task.workspace_id)",
        "DELETE FROM kanbantask WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = kanbantask.workspace_id)",
        "DELETE FROM event WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = event.workspace_id)",
        "DELETE FROM initiative WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = initiative.workspace_id)",
        "DELETE FROM tasktype WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = tasktype.workspace_id)",
        "DELETE FROM chathistory WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = chathistory.workspace_id)",
        "DELETE FROM widget WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = widget.workspace_id)",
        "DELETE FROM workspacecreationsession WHERE created_workspace_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = workspacecreationsession.created_workspace_id)",
        "DELETE FROM workspacetag WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = workspacetag.workspace_id)",
        "DELETE FROM workflowtransition WHERE NOT EXISTS (SELECT 1 FROM workflow JOIN workspace ON workspace.id = workflow.workspace_id WHERE workflow.id = workflowtransition.workflow_id)",
        "DELETE FROM workflowstate WHERE NOT EXISTS (SELECT 1 FROM workflow JOIN workspace ON workspace.id = workflow.workspace_id WHERE workflow.id = workflowstate.workflow_id)",
        "DELETE FROM workflow WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE workspace.id = workflow.workspace_id)",
    )

    deleted_rows = 0
    async with db_engine.begin() as conn:
        for statement in cleanup_statements:
            result = await conn.execute(text(statement))
            deleted_rows += result.rowcount or 0

    if deleted_rows > 0:
        logger.info(
            "Limpieza de dominio huérfano: %s fila(s) eliminadas tras detectar referencias a workspaces borrados.",
            deleted_rows,
        )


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
            try:
                board_config = await kanban_service.sync_board_workflow(session, board)
            except kanban_service.KanbanDomainError as exc:
                # Un board corrupto no puede impedir que arranque toda la app.
                logger.error("Board kanban %s omitido al arrancar: %s", board.id, exc)
                continue
            workflow_id = kanban_service.get_board_workflow_id(board)

            legacy_tasks_result = await session.execute(
                select(KanbanTask).where(KanbanTask.board_widget_id == str(board.id))
            )
            legacy_tasks = list(legacy_tasks_result.scalars().all())

            for legacy_task in legacy_tasks:
                # Se copia una sola vez: si la fila siguiera ahí, una tarea borrada
                # por el usuario reaparecería en el siguiente arranque.
                await session.delete(legacy_task)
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


async def purge_old_chat_history(db_engine, keep_per_workspace: int = 50) -> int:
    """Mantiene solo los últimos `keep_per_workspace` registros de chat por workspace."""
    async with db_engine.begin() as conn:
        result = await conn.execute(
            text(
                "DELETE FROM chathistory "
                "WHERE id IN ("
                "  SELECT id FROM ("
                "    SELECT id, ROW_NUMBER() OVER "
                "      (PARTITION BY workspace_id ORDER BY created_at DESC) as rn"
                "    FROM chathistory"
                "  ) WHERE rn > :keep"
                ")"
            ),
            {"keep": keep_per_workspace},
        )
        return result.rowcount or 0


async def run_startup_tasks(db_engine) -> None:
    logger.info("Iniciando conexión a la base de datos...")
    await ensure_schema(db_engine)
    await cleanup_orphan_workspace_domain_rows(db_engine)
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

    history_purged = await purge_old_chat_history(db_engine)
    if history_purged > 0:
        logger.info(
            "Auto-purge: %s entrada(s) de historial de chat antiguo eliminadas.",
            history_purged,
        )
    else:
        logger.info("Auto-purge: historial de chat dentro del límite.")
