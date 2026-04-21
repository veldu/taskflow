from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import and_, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Event, Initiative, Task, TaskScheduleBlock, TaskTimeEntry
from app.services.service_errors import ServiceNotFoundError


EVENT_STATUSES = {"confirmed", "cancelled"}
TIME_ENTRY_SOURCES = {"tracker", "manual"}
SCHEDULE_BLOCK_STATUSES = {"planned", "cancelled", "completed"}
SCHEDULE_BLOCK_SOURCES = {"manual", "ai", "drag_drop"}
INITIATIVE_STATUSES = {"active", "on_hold", "completed", "cancelled"}


def _utcnow() -> datetime:
    return datetime.utcnow()


async def _maybe_flush(session: AsyncSession) -> None:
    flush = getattr(session, "flush", None)
    if flush is not None:
        await flush()


def _validate_time_window(starts_at: datetime, ends_at: datetime) -> None:
    if ends_at <= starts_at:
        raise ValueError("La fecha de fin debe ser posterior al inicio.")


def _normalize_datetime(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None

    if value.tzinfo is not None and value.utcoffset() is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)

    return value


def _normalize_title(value: str, field_name: str) -> str:
    clean_value = value.strip()
    if not clean_value:
        raise ValueError("El campo %s no puede estar vacío." % field_name)
    return clean_value


async def get_task_for_workspace(session: AsyncSession, workspace_id: str, task_id: str) -> Task:
    task = await session.get(Task, task_id)
    if not task or task.workspace_id != workspace_id:
        raise ValueError("La tarea indicada no pertenece al workspace.")
    return task


async def get_task_or_raise(session: AsyncSession, task_id: str) -> Task:
    task = await session.get(Task, task_id)
    if not task:
        raise ServiceNotFoundError("Tarea no encontrada")
    return task


async def get_event_or_raise(session: AsyncSession, event_id: str) -> Event:
    event = await session.get(Event, event_id)
    if not event:
        raise ServiceNotFoundError("Evento no encontrado")
    return event


async def get_time_entry_or_raise(session: AsyncSession, entry_id: str) -> TaskTimeEntry:
    entry = await session.get(TaskTimeEntry, entry_id)
    if not entry:
        raise ServiceNotFoundError("Entrada de tiempo no encontrada")
    return entry


async def get_schedule_block_or_raise(session: AsyncSession, block_id: str) -> TaskScheduleBlock:
    block = await session.get(TaskScheduleBlock, block_id)
    if not block:
        raise ServiceNotFoundError("Bloque planificado no encontrado")
    return block


async def get_initiative_or_raise(session: AsyncSession, initiative_id: str) -> Initiative:
    initiative = await session.get(Initiative, initiative_id)
    if not initiative:
        raise ServiceNotFoundError("Initiative no encontrada")
    return initiative


async def get_active_time_entry_for_workspace(
    session: AsyncSession,
    workspace_id: str,
) -> Optional[TaskTimeEntry]:
    result = await session.execute(
        select(TaskTimeEntry)
        .where(
            TaskTimeEntry.workspace_id == workspace_id,
            TaskTimeEntry.ended_at.is_(None),
        )
        .order_by(TaskTimeEntry.started_at.desc(), TaskTimeEntry.created_at.desc())
    )
    return result.scalars().first()


async def _ensure_no_time_entry_overlap(
    session: AsyncSession,
    workspace_id: str,
    started_at: datetime,
    ended_at: Optional[datetime],
    exclude_entry_id: Optional[str] = None,
) -> None:
    if ended_at is None:
        filters = [
            TaskTimeEntry.workspace_id == workspace_id,
            TaskTimeEntry.ended_at.is_(None),
        ]
        if exclude_entry_id:
            filters.append(TaskTimeEntry.id != exclude_entry_id)
        result = await session.execute(select(TaskTimeEntry).where(*filters))
        active_entry = result.scalars().first()
        if active_entry is not None:
            raise ValueError("Ya existe una entrada de tiempo activa en este workspace.")
        return

    overlap_condition = and_(
        TaskTimeEntry.started_at < ended_at,
        or_(TaskTimeEntry.ended_at.is_(None), TaskTimeEntry.ended_at > started_at),
    )
    filters = [
        TaskTimeEntry.workspace_id == workspace_id,
        overlap_condition,
    ]
    if exclude_entry_id:
        filters.append(TaskTimeEntry.id != exclude_entry_id)

    result = await session.execute(select(TaskTimeEntry).where(*filters))
    overlapping_entry = result.scalars().first()
    if overlapping_entry is not None:
        raise ValueError("La entrada de tiempo se solapa con otra existente en el workspace.")


async def _recalculate_task_tracked_minutes(session: AsyncSession, task_id: str) -> None:
    task = await session.get(Task, task_id)
    if task is None:
        return

    result = await session.execute(
        select(TaskTimeEntry)
        .where(TaskTimeEntry.task_id == task_id)
        .order_by(TaskTimeEntry.started_at.asc(), TaskTimeEntry.created_at.asc())
    )
    entries = list(result.scalars().all())
    tracked_minutes = 0
    for entry in entries:
        if entry.ended_at is None:
            continue
        duration_seconds = (entry.ended_at - entry.started_at).total_seconds()
        if duration_seconds > 0:
            tracked_minutes += int(duration_seconds // 60)

    task.tracked_minutes = tracked_minutes
    task.updated_at = _utcnow()
    session.add(task)


async def _serialize_time_entry(session: AsyncSession, entry: TaskTimeEntry) -> Dict[str, Any]:
    task = await session.get(Task, entry.task_id)
    return {
        "id": entry.id,
        "workspace_id": entry.workspace_id,
        "task_id": entry.task_id,
        "task_title": task.title if task else "Task",
        "initiative_id": task.initiative_id if task else None,
        "started_at": entry.started_at,
        "ended_at": entry.ended_at,
        "source": entry.source,
        "notes": entry.notes,
        "metadata": entry.metadata_payload,
        "created_at": entry.created_at,
        "updated_at": entry.updated_at,
    }


async def _serialize_schedule_block(session: AsyncSession, block: TaskScheduleBlock) -> Dict[str, Any]:
    task = await session.get(Task, block.task_id)
    return {
        "id": block.id,
        "workspace_id": block.workspace_id,
        "task_id": block.task_id,
        "task_title": task.title if task else "Task",
        "initiative_id": task.initiative_id if task else None,
        "starts_at": block.starts_at,
        "ends_at": block.ends_at,
        "all_day": block.all_day,
        "status": block.status,
        "source": block.source,
        "created_at": block.created_at,
        "updated_at": block.updated_at,
    }


async def _serialize_initiative(session: AsyncSession, initiative: Initiative) -> Dict[str, Any]:
    result = await session.execute(
        select(Task)
        .where(
            Task.workspace_id == initiative.workspace_id,
            Task.initiative_id == initiative.id,
        )
        .order_by(Task.created_at.asc())
    )
    tasks = list(result.scalars().all())
    total_task_count = len(tasks)
    completed_task_count = len([task for task in tasks if task.completed])
    total_estimate_minutes = sum(task.estimate_minutes or 0 for task in tasks)
    total_tracked_minutes = sum(task.tracked_minutes or 0 for task in tasks)
    progress = (completed_task_count / total_task_count) if total_task_count > 0 else 0
    next_status = initiative.status
    if total_task_count > 0 and completed_task_count == total_task_count and initiative.status == "active":
        next_status = "completed"
    return {
        "id": initiative.id,
        "workspace_id": initiative.workspace_id,
        "title": initiative.title,
        "description": initiative.description,
        "color": initiative.color,
        "status": next_status,
        "target_date": initiative.target_date,
        "progress": progress,
        "total_task_count": total_task_count,
        "completed_task_count": completed_task_count,
        "total_estimate_minutes": total_estimate_minutes,
        "total_tracked_minutes": total_tracked_minutes,
        "created_at": initiative.created_at,
        "updated_at": initiative.updated_at,
    }


async def list_workspace_initiatives(session: AsyncSession, workspace_id: str) -> List[Initiative]:
    result = await session.execute(
        select(Initiative)
        .where(Initiative.workspace_id == workspace_id)
        .order_by(Initiative.updated_at.desc(), Initiative.created_at.desc())
    )
    return list(result.scalars().all())


async def create_event(
    session: AsyncSession,
    workspace_id: str,
    *,
    title: str,
    description: str,
    starts_at: datetime,
    ends_at: datetime,
    all_day: bool,
    timezone: str,
    color: Optional[str],
    location: Optional[str],
    status: str,
) -> Event:
    starts_at = _normalize_datetime(starts_at)
    ends_at = _normalize_datetime(ends_at)
    _validate_time_window(starts_at, ends_at)
    if status not in EVENT_STATUSES:
        raise ValueError("Estado de evento no válido.")

    now = _utcnow()
    event = Event(
        workspace_id=workspace_id,
        title=_normalize_title(title, "title"),
        description=description,
        starts_at=starts_at,
        ends_at=ends_at,
        all_day=all_day,
        timezone=timezone or "UTC",
        color=color,
        location=location,
        status=status,
        created_at=now,
        updated_at=now,
    )
    session.add(event)
    await session.commit()
    await session.refresh(event)
    return event


async def update_event(
    session: AsyncSession,
    event_id: str,
    *,
    title: Optional[str] = None,
    description: Optional[str] = None,
    starts_at: Optional[datetime] = None,
    ends_at: Optional[datetime] = None,
    all_day: Optional[bool] = None,
    timezone: Optional[str] = None,
    color: Optional[str] = None,
    location: Optional[str] = None,
    status: Optional[str] = None,
) -> Event:
    event = await get_event_or_raise(session, event_id)
    normalized_starts_at = _normalize_datetime(starts_at)
    normalized_ends_at = _normalize_datetime(ends_at)
    next_starts_at = normalized_starts_at or event.starts_at
    next_ends_at = normalized_ends_at or event.ends_at
    _validate_time_window(next_starts_at, next_ends_at)

    if title is not None:
        event.title = _normalize_title(title, "title")
    if description is not None:
        event.description = description
    if normalized_starts_at is not None:
        event.starts_at = normalized_starts_at
    if normalized_ends_at is not None:
        event.ends_at = normalized_ends_at
    if all_day is not None:
        event.all_day = all_day
    if timezone is not None:
        event.timezone = timezone
    if color is not None:
        event.color = color
    if location is not None:
        event.location = location
    if status is not None:
        if status not in EVENT_STATUSES:
            raise ValueError("Estado de evento no válido.")
        event.status = status

    event.updated_at = _utcnow()
    session.add(event)
    await session.commit()
    await session.refresh(event)
    return event


async def delete_event(session: AsyncSession, event_id: str) -> None:
    event = await get_event_or_raise(session, event_id)
    await session.delete(event)
    await session.commit()


async def create_time_entry(
    session: AsyncSession,
    workspace_id: str,
    task_id: str,
    *,
    started_at: datetime,
    ended_at: Optional[datetime],
    source: str,
    notes: str,
    metadata: Dict[str, Any],
) -> TaskTimeEntry:
    started_at = _normalize_datetime(started_at)
    ended_at = _normalize_datetime(ended_at)
    task = await get_task_for_workspace(session, workspace_id, task_id)
    if source not in TIME_ENTRY_SOURCES:
        raise ValueError("Source de entrada de tiempo no válido.")
    if ended_at is not None:
        _validate_time_window(started_at, ended_at)

    active_entry = await get_active_time_entry_for_workspace(session, workspace_id)
    if active_entry is not None and active_entry.task_id != task_id:
        active_entry.ended_at = started_at
        active_entry.updated_at = _utcnow()
        _validate_time_window(active_entry.started_at, active_entry.ended_at)
        await _ensure_no_time_entry_overlap(
            session,
            workspace_id,
            active_entry.started_at,
            active_entry.ended_at,
            exclude_entry_id=active_entry.id,
        )
        session.add(active_entry)
        await _maybe_flush(session)
        await _recalculate_task_tracked_minutes(session, active_entry.task_id)
    elif active_entry is not None and ended_at is None:
        raise ValueError("La tarea ya tiene una entrada activa en este workspace.")

    await _ensure_no_time_entry_overlap(session, workspace_id, started_at, ended_at)

    now = _utcnow()
    entry = TaskTimeEntry(
        workspace_id=workspace_id,
        task_id=task.id,
        started_at=started_at,
        ended_at=ended_at,
        source=source,
        notes=notes,
        metadata_payload=metadata,
        created_at=now,
        updated_at=now,
    )
    session.add(entry)
    await _maybe_flush(session)
    await _recalculate_task_tracked_minutes(session, task.id)
    await session.commit()
    await session.refresh(entry)
    return entry


async def update_time_entry(
    session: AsyncSession,
    entry_id: str,
    *,
    started_at: Optional[datetime] = None,
    ended_at: Optional[datetime] = None,
    ended_at_provided: bool = False,
    source: Optional[str] = None,
    notes: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> TaskTimeEntry:
    entry = await get_time_entry_or_raise(session, entry_id)
    normalized_starts_at = _normalize_datetime(started_at)
    normalized_ended_at = _normalize_datetime(ended_at)
    next_started_at = normalized_starts_at or entry.started_at
    next_ended_at = normalized_ended_at if ended_at_provided else entry.ended_at
    if source is not None and source not in TIME_ENTRY_SOURCES:
        raise ValueError("Source de entrada de tiempo no válido.")
    if next_ended_at is not None:
        _validate_time_window(next_started_at, next_ended_at)
    await _ensure_no_time_entry_overlap(
        session,
        entry.workspace_id,
        next_started_at,
        next_ended_at,
        exclude_entry_id=entry.id,
    )

    if normalized_starts_at is not None:
        entry.started_at = normalized_starts_at
    if ended_at_provided:
        entry.ended_at = normalized_ended_at
    if source is not None:
        entry.source = source
    if notes is not None:
        entry.notes = notes
    if metadata is not None:
        entry.metadata_payload = metadata
    entry.updated_at = _utcnow()
    session.add(entry)
    await _maybe_flush(session)
    await _recalculate_task_tracked_minutes(session, entry.task_id)
    await session.commit()
    await session.refresh(entry)
    return entry


async def delete_time_entry(session: AsyncSession, entry_id: str) -> None:
    entry = await get_time_entry_or_raise(session, entry_id)
    task_id = entry.task_id
    await session.delete(entry)
    await _maybe_flush(session)
    await _recalculate_task_tracked_minutes(session, task_id)
    await session.commit()


async def create_schedule_block(
    session: AsyncSession,
    workspace_id: str,
    task_id: str,
    *,
    starts_at: datetime,
    ends_at: datetime,
    all_day: bool,
    status: str,
    source: str,
) -> TaskScheduleBlock:
    starts_at = _normalize_datetime(starts_at)
    ends_at = _normalize_datetime(ends_at)
    task = await get_task_for_workspace(session, workspace_id, task_id)
    _validate_time_window(starts_at, ends_at)
    if status not in SCHEDULE_BLOCK_STATUSES:
        raise ValueError("Estado de bloque planificado no válido.")
    if source not in SCHEDULE_BLOCK_SOURCES:
        raise ValueError("Source de bloque planificado no válido.")

    now = _utcnow()
    block = TaskScheduleBlock(
        workspace_id=workspace_id,
        task_id=task.id,
        starts_at=starts_at,
        ends_at=ends_at,
        all_day=all_day,
        status=status,
        source=source,
        created_at=now,
        updated_at=now,
    )
    session.add(block)
    await session.commit()
    await session.refresh(block)
    return block


async def update_schedule_block(
    session: AsyncSession,
    block_id: str,
    *,
    starts_at: Optional[datetime] = None,
    ends_at: Optional[datetime] = None,
    all_day: Optional[bool] = None,
    status: Optional[str] = None,
    source: Optional[str] = None,
) -> TaskScheduleBlock:
    block = await get_schedule_block_or_raise(session, block_id)
    normalized_starts_at = _normalize_datetime(starts_at)
    normalized_ends_at = _normalize_datetime(ends_at)
    next_starts_at = normalized_starts_at or block.starts_at
    next_ends_at = normalized_ends_at or block.ends_at
    _validate_time_window(next_starts_at, next_ends_at)
    if status is not None and status not in SCHEDULE_BLOCK_STATUSES:
        raise ValueError("Estado de bloque planificado no válido.")
    if source is not None and source not in SCHEDULE_BLOCK_SOURCES:
        raise ValueError("Source de bloque planificado no válido.")

    if normalized_starts_at is not None:
        block.starts_at = normalized_starts_at
    if normalized_ends_at is not None:
        block.ends_at = normalized_ends_at
    if all_day is not None:
        block.all_day = all_day
    if status is not None:
        block.status = status
    if source is not None:
        block.source = source
    block.updated_at = _utcnow()
    session.add(block)
    await session.commit()
    await session.refresh(block)
    return block


async def delete_schedule_block(session: AsyncSession, block_id: str) -> None:
    block = await get_schedule_block_or_raise(session, block_id)
    await session.delete(block)
    await session.commit()


async def create_initiative(
    session: AsyncSession,
    workspace_id: str,
    *,
    title: str,
    description: str,
    color: Optional[str],
    status: str,
    target_date: Optional[date],
) -> Initiative:
    if status not in INITIATIVE_STATUSES:
        raise ValueError("Estado de initiative no válido.")
    now = _utcnow()
    initiative = Initiative(
        workspace_id=workspace_id,
        title=_normalize_title(title, "title"),
        description=description,
        color=color,
        status=status,
        target_date=target_date,
        created_at=now,
        updated_at=now,
    )
    session.add(initiative)
    await session.commit()
    await session.refresh(initiative)
    return initiative


async def update_initiative(
    session: AsyncSession,
    initiative_id: str,
    *,
    title: Optional[str] = None,
    description: Optional[str] = None,
    color: Optional[str] = None,
    status: Optional[str] = None,
    target_date: Optional[date] = None,
    target_date_provided: bool = False,
) -> Initiative:
    initiative = await get_initiative_or_raise(session, initiative_id)
    if status is not None and status not in INITIATIVE_STATUSES:
        raise ValueError("Estado de initiative no válido.")
    if title is not None:
        initiative.title = _normalize_title(title, "title")
    if description is not None:
        initiative.description = description
    if color is not None:
        initiative.color = color
    if status is not None:
        initiative.status = status
    if target_date_provided:
        initiative.target_date = target_date
    initiative.updated_at = _utcnow()
    session.add(initiative)
    await session.commit()
    await session.refresh(initiative)
    return initiative


async def delete_initiative(session: AsyncSession, initiative_id: str) -> None:
    initiative = await get_initiative_or_raise(session, initiative_id)
    result = await session.execute(select(Task).where(Task.initiative_id == initiative.id))
    tasks = list(result.scalars().all())
    for task in tasks:
        task.initiative_id = None
        task.updated_at = _utcnow()
        session.add(task)
    await session.delete(initiative)
    await session.commit()


async def list_calendar_range(
    session: AsyncSession,
    workspace_id: str,
    range_from: datetime,
    range_to: datetime,
) -> Dict[str, Any]:
    events_result = await session.execute(
        select(Event)
        .where(
            Event.workspace_id == workspace_id,
            Event.starts_at < range_to,
            Event.ends_at > range_from,
        )
        .order_by(Event.starts_at.asc(), Event.created_at.asc())
    )
    events = list(events_result.scalars().all())

    blocks_result = await session.execute(
        select(TaskScheduleBlock)
        .where(
            TaskScheduleBlock.workspace_id == workspace_id,
            TaskScheduleBlock.starts_at < range_to,
            TaskScheduleBlock.ends_at > range_from,
        )
        .order_by(TaskScheduleBlock.starts_at.asc(), TaskScheduleBlock.created_at.asc())
    )
    schedule_blocks = list(blocks_result.scalars().all())

    time_entries_result = await session.execute(
        select(TaskTimeEntry)
        .where(
            TaskTimeEntry.workspace_id == workspace_id,
            TaskTimeEntry.started_at < range_to,
            or_(TaskTimeEntry.ended_at.is_(None), TaskTimeEntry.ended_at > range_from),
        )
        .order_by(TaskTimeEntry.started_at.asc(), TaskTimeEntry.created_at.asc())
    )
    time_entries = list(time_entries_result.scalars().all())

    deadlines_result = await session.execute(
        select(Task)
        .where(
            Task.workspace_id == workspace_id,
            Task.due_date.is_not(None),
            Task.due_date >= range_from.date(),
            Task.due_date <= range_to.date(),
        )
        .order_by(Task.due_date.asc(), Task.updated_at.desc())
    )
    deadline_tasks = list(deadlines_result.scalars().all())

    active_entry = await get_active_time_entry_for_workspace(session, workspace_id)

    return {
        "events": events,
        "deadlines": [
            {
                "id": "deadline-%s" % task.id,
                "workspace_id": task.workspace_id,
                "task_id": task.id,
                "task_title": task.title,
                "initiative_id": task.initiative_id,
                "due_date": task.due_date,
                "completed": task.completed,
            }
            for task in deadline_tasks
            if task.due_date is not None
        ],
        "schedule_blocks": [await _serialize_schedule_block(session, block) for block in schedule_blocks],
        "time_entries": [await _serialize_time_entry(session, entry) for entry in time_entries],
        "active_time_entry": await _serialize_time_entry(session, active_entry) if active_entry else None,
    }


async def serialize_time_entry(session: AsyncSession, entry: TaskTimeEntry) -> Dict[str, Any]:
    return await _serialize_time_entry(session, entry)


async def serialize_schedule_block(session: AsyncSession, block: TaskScheduleBlock) -> Dict[str, Any]:
    return await _serialize_schedule_block(session, block)


async def serialize_initiative(session: AsyncSession, initiative: Initiative) -> Dict[str, Any]:
    return await _serialize_initiative(session, initiative)
