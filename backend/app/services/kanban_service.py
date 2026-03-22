from datetime import date, datetime
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import KanbanTask, Widget


class KanbanDomainError(Exception):
    pass


def _utcnow() -> datetime:
    return datetime.utcnow()


def normalize_tags(raw_tags: Any) -> List[Dict[str, str]]:
    if not isinstance(raw_tags, list):
        return []

    normalized: List[Dict[str, str]] = []
    for raw_tag in raw_tags:
        if not isinstance(raw_tag, dict):
            continue
        label = raw_tag.get("label")
        color = raw_tag.get("color")
        if not isinstance(label, str) or not label.strip():
            continue
        if not isinstance(color, str) or not color.strip():
            color = "#38bdf8"
        tag_id = raw_tag.get("id")
        normalized.append({
            "id": str(tag_id) if isinstance(tag_id, str) and tag_id else str(uuid.uuid4()),
            "label": label.strip(),
            "color": color.strip(),
        })
    return normalized


def normalize_tag_catalog(raw_catalog: Any) -> List[Dict[str, str]]:
    if not isinstance(raw_catalog, list):
        return []

    normalized: List[Dict[str, str]] = []
    seen_labels = set()

    for raw_tag in raw_catalog:
        if not isinstance(raw_tag, dict):
            continue

        label = raw_tag.get("label")
        if not isinstance(label, str) or not label.strip():
            continue

        normalized_label = label.strip()
        lowered_label = normalized_label.lower()
        if lowered_label in seen_labels:
            continue

        seen_labels.add(lowered_label)
        color = raw_tag.get("color")
        normalized.append({
            "id": str(raw_tag.get("id")) if isinstance(raw_tag.get("id"), str) and raw_tag.get("id") else str(uuid.uuid4()),
            "label": normalized_label,
            "color": color.strip() if isinstance(color, str) and color.strip() else "#38bdf8",
        })

    return normalized


def normalize_board_config(raw_config: Any) -> Dict[str, Any]:
    if not isinstance(raw_config, dict):
        raw_config = {}

    raw_columns = raw_config.get("columns")
    columns: Dict[str, Dict[str, str]] = {}
    if isinstance(raw_columns, dict):
        for column_id, column in raw_columns.items():
            if not isinstance(column_id, str) or not isinstance(column, dict):
                continue
            title = column.get("title")
            columns[column_id] = {
                "id": column_id,
                "title": title if isinstance(title, str) and title.strip() else "Nueva columna",
            }

    raw_order = raw_config.get("columnOrder") if isinstance(raw_config.get("columnOrder"), list) else []
    column_order = [column_id for column_id in raw_order if isinstance(column_id, str) and column_id in columns]
    for column_id in columns.keys():
        if column_id not in column_order:
            column_order.append(column_id)

    if not column_order:
        raise KanbanDomainError("El board kanban no tiene columnas válidas.")

    tag_catalog = normalize_tag_catalog(raw_config.get("tagCatalog"))

    return {
        "version": 2,
        "columnOrder": column_order,
        "columns": columns,
        "tagCatalog": tag_catalog,
    }


async def get_board_widget(session: AsyncSession, board_widget_id: str) -> Widget:
    widget = await session.get(Widget, board_widget_id)
    if not widget or widget.is_archived:
        raise KanbanDomainError("Board kanban no encontrado.")
    if widget.type != "kanban":
        raise KanbanDomainError("El widget indicado no es un kanban.")
    return widget


async def get_task(session: AsyncSession, task_id: str) -> KanbanTask:
    task = await session.get(KanbanTask, task_id)
    if not task:
        raise KanbanDomainError("Tarea kanban no encontrada.")
    return task


def assert_column_exists(board_config: Dict[str, Any], column_id: str) -> None:
    columns = board_config.get("columns", {})
    if column_id not in columns:
        raise KanbanDomainError("La columna indicada no existe en el board.")


async def assert_board_task_consistency(session: AsyncSession, task: KanbanTask, board: Widget) -> None:
    if task.board_widget_id != str(board.id):
        raise KanbanDomainError("La tarea no pertenece al board indicado.")
    if task.workspace_id != board.workspace_id:
        raise KanbanDomainError("La tarea y el board no pertenecen al mismo workspace.")


async def list_tasks(session: AsyncSession, board_widget_id: str) -> List[KanbanTask]:
    board = await get_board_widget(session, board_widget_id)
    board_config = normalize_board_config(board.config)
    column_positions = {
        column_id: index for index, column_id in enumerate(board_config["columnOrder"])
    }

    result = await session.execute(
        select(KanbanTask)
        .where(KanbanTask.board_widget_id == board_widget_id)
        .order_by(KanbanTask.position.asc(), KanbanTask.created_at.asc())
    )
    tasks = list(result.scalars().all())

    for task in tasks:
        await assert_board_task_consistency(session, task, board)
        assert_column_exists(board_config, task.column_id)

    return sorted(
        tasks,
        key=lambda task: (
            column_positions.get(task.column_id, len(column_positions)),
            task.position,
            task.created_at,
        ),
    )


async def _list_tasks_in_column(session: AsyncSession, board_widget_id: str, column_id: str) -> List[KanbanTask]:
    result = await session.execute(
        select(KanbanTask)
        .where(
            KanbanTask.board_widget_id == board_widget_id,
            KanbanTask.column_id == column_id,
        )
        .order_by(KanbanTask.position.asc(), KanbanTask.created_at.asc())
    )
    return list(result.scalars().all())


async def compact_positions(session: AsyncSession, board_widget_id: str, column_id: str) -> List[KanbanTask]:
    tasks = await _list_tasks_in_column(session, board_widget_id, column_id)
    now = _utcnow()
    for index, task in enumerate(tasks):
        next_position = (index + 1) * 1000
        if task.position != next_position:
            task.position = next_position
            task.updated_at = now
            session.add(task)
    return tasks


def _compute_insert_position(tasks: List[KanbanTask], target_index: int) -> int:
    if not tasks:
        return 1000

    clamped_index = max(0, min(target_index, len(tasks)))
    if clamped_index == len(tasks):
        return tasks[-1].position + 1000

    if clamped_index == 0:
        next_task = tasks[0]
        return next_task.position // 2 if next_task.position > 1 else next_task.position

    prev_task = tasks[clamped_index - 1]
    next_task = tasks[clamped_index]
    return (prev_task.position + next_task.position) // 2


def _position_collision(tasks: List[KanbanTask], target_index: int, new_position: int) -> bool:
    clamped_index = max(0, min(target_index, len(tasks)))
    prev_position: Optional[int] = tasks[clamped_index - 1].position if clamped_index > 0 else None
    next_position: Optional[int] = tasks[clamped_index].position if clamped_index < len(tasks) else None

    if prev_position is not None and new_position <= prev_position:
        return True
    if next_position is not None and new_position >= next_position:
        return True
    return False


async def _resolve_insert_position(
    session: AsyncSession,
    board_widget_id: str,
    column_id: str,
    target_index: int,
) -> int:
    tasks = await _list_tasks_in_column(session, board_widget_id, column_id)
    new_position = _compute_insert_position(tasks, target_index)
    if _position_collision(tasks, target_index, new_position):
        tasks = await compact_positions(session, board_widget_id, column_id)
        new_position = _compute_insert_position(tasks, target_index)
    return new_position


async def create_task(
    session: AsyncSession,
    board_widget_id: str,
    column_id: str,
    title: str,
    description: str = "",
    due_date: Optional[date] = None,
    tags: Optional[List[Dict[str, str]]] = None,
) -> KanbanTask:
    board = await get_board_widget(session, board_widget_id)
    board_config = normalize_board_config(board.config)
    assert_column_exists(board_config, column_id)
    clean_title = title.strip()
    if not clean_title:
        raise KanbanDomainError("El título de la tarea no puede estar vacío.")

    position = await _resolve_insert_position(
        session=session,
        board_widget_id=board_widget_id,
        column_id=column_id,
        target_index=len(await _list_tasks_in_column(session, board_widget_id, column_id)),
    )
    now = _utcnow()
    task = KanbanTask(
        workspace_id=board.workspace_id,
        board_widget_id=str(board.id),
        column_id=column_id,
        title=clean_title,
        description=description,
        due_date=due_date,
        tags=normalize_tags(tags),
        position=position,
        created_at=now,
        updated_at=now,
    )
    board.updated_at = now
    session.add(task)
    session.add(board)
    await session.commit()
    await session.refresh(task)
    return task


async def update_task(
    session: AsyncSession,
    task_id: str,
    title: Optional[str] = None,
    description: Optional[str] = None,
    due_date: Optional[date] = None,
    due_date_provided: bool = False,
    tags: Optional[List[Dict[str, str]]] = None,
) -> KanbanTask:
    task = await get_task(session, task_id)
    board = await get_board_widget(session, task.board_widget_id)
    await assert_board_task_consistency(session, task, board)
    normalize_board_config(board.config)

    if title is not None:
        clean_title = title.strip()
        if not clean_title:
            raise KanbanDomainError("El título de la tarea no puede estar vacío.")
        task.title = clean_title
    if description is not None:
        task.description = description
    if due_date_provided:
        task.due_date = due_date
    if tags is not None:
        task.tags = normalize_tags(tags)

    now = _utcnow()
    task.updated_at = now
    board.updated_at = now
    session.add(task)
    session.add(board)
    await session.commit()
    await session.refresh(task)
    return task


async def move_task(
    session: AsyncSession,
    task_id: str,
    target_column_id: str,
    target_index: int,
) -> KanbanTask:
    task = await get_task(session, task_id)
    board = await get_board_widget(session, task.board_widget_id)
    await assert_board_task_consistency(session, task, board)
    board_config = normalize_board_config(board.config)
    assert_column_exists(board_config, target_column_id)

    source_column_id = task.column_id
    task.column_id = target_column_id
    task.position = await _resolve_insert_position(
        session=session,
        board_widget_id=task.board_widget_id,
        column_id=target_column_id,
        target_index=target_index,
    )

    now = _utcnow()
    task.updated_at = now
    board.updated_at = now
    session.add(task)
    session.add(board)
    await session.commit()

    if source_column_id != target_column_id:
        await compact_positions(session, task.board_widget_id, source_column_id)
        await session.commit()

    await session.refresh(task)
    return task


async def delete_task(session: AsyncSession, task_id: str) -> None:
    task = await get_task(session, task_id)
    board = await get_board_widget(session, task.board_widget_id)
    await assert_board_task_consistency(session, task, board)
    normalize_board_config(board.config)

    source_column_id = task.column_id
    board.updated_at = _utcnow()
    session.add(board)
    await session.delete(task)
    await session.commit()
    await compact_positions(session, str(board.id), source_column_id)
    await session.commit()


async def assert_column_can_be_deleted(session: AsyncSession, board_widget_id: str, column_id: str) -> None:
    tasks = await _list_tasks_in_column(session, board_widget_id, column_id)
    if tasks:
        raise KanbanDomainError("No se puede borrar una columna que todavía contiene tareas.")
