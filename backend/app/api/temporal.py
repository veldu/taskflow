from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.temporal import (
    CalendarRangeResponse,
    EventCreate,
    EventRead,
    EventUpdate,
    InitiativeCreate,
    InitiativeListResponse,
    InitiativeRead,
    InitiativeUpdate,
    TaskScheduleBlockCreate,
    TaskScheduleBlockRead,
    TaskScheduleBlockUpdate,
    TaskTimeEntryCreate,
    TaskTimeEntryRead,
    TaskTimeEntryUpdate,
)
from app.services import temporal_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()


async def to_event_read(event) -> EventRead:
    return EventRead.model_validate(event)


async def to_time_entry_read(session: AsyncSession, entry) -> TaskTimeEntryRead:
    return TaskTimeEntryRead.model_validate(await temporal_service.serialize_time_entry(session, entry))


async def to_schedule_block_read(session: AsyncSession, block) -> TaskScheduleBlockRead:
    return TaskScheduleBlockRead.model_validate(await temporal_service.serialize_schedule_block(session, block))


async def to_initiative_read(session: AsyncSession, initiative) -> InitiativeRead:
    return InitiativeRead.model_validate(await temporal_service.serialize_initiative(session, initiative))


@router.get("/calendar/workspaces/{workspace_id}", response_model=CalendarRangeResponse)
async def get_calendar_range(
    workspace_id: str,
    from_: datetime = Query(alias="from"),
    to: datetime = Query(),
    session: AsyncSession = Depends(get_session),
):
    if to <= from_:
        raise HTTPException(status_code=400, detail="The visible range is not valid.")
    payload = await temporal_service.list_calendar_range(session, workspace_id, from_, to)
    return CalendarRangeResponse.model_validate(payload)


@router.post("/events/workspaces/{workspace_id}", response_model=EventRead)
async def create_event(
    workspace_id: str,
    data: EventCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        event = await temporal_service.create_event(
            session,
            workspace_id,
            title=data.title,
            description=data.description,
            starts_at=data.starts_at,
            ends_at=data.ends_at,
            all_day=data.all_day,
            timezone=data.timezone,
            color=data.color,
            location=data.location,
            status=data.status,
        )
        return await to_event_read(event)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/events/{event_id}", response_model=EventRead)
async def update_event(
    event_id: str,
    data: EventUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        event = await temporal_service.update_event(
            session,
            event_id,
            title=data.title,
            description=data.description,
            starts_at=data.starts_at,
            ends_at=data.ends_at,
            all_day=data.all_day,
            timezone=data.timezone,
            color=data.color,
            location=data.location,
            status=data.status,
        )
        return await to_event_read(event)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/events/{event_id}")
async def delete_event(
    event_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await temporal_service.delete_event(session, event_id)
        return {"status": "success", "event_id": event_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/tasks/{task_id}/time-entries", response_model=TaskTimeEntryRead)
async def create_time_entry(
    task_id: str,
    data: TaskTimeEntryCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await temporal_service.get_task_or_raise(session, task_id)
        entry = await temporal_service.create_time_entry(
            session,
            task.workspace_id,
            task_id,
            started_at=data.started_at,
            ended_at=data.ended_at,
            source=data.source,
            notes=data.notes,
            metadata=data.metadata,
        )
        return await to_time_entry_read(session, entry)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/time-entries/{entry_id}", response_model=TaskTimeEntryRead)
async def update_time_entry(
    entry_id: str,
    data: TaskTimeEntryUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        entry = await temporal_service.update_time_entry(
            session,
            entry_id,
            started_at=data.started_at,
            ended_at=data.ended_at,
            ended_at_provided="ended_at" in data.model_fields_set,
            source=data.source,
            notes=data.notes,
            metadata=data.metadata,
        )
        return await to_time_entry_read(session, entry)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/time-entries/{entry_id}")
async def delete_time_entry(
    entry_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await temporal_service.delete_time_entry(session, entry_id)
        return {"status": "success", "entry_id": entry_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/tasks/{task_id}/schedule-blocks", response_model=TaskScheduleBlockRead)
async def create_schedule_block(
    task_id: str,
    data: TaskScheduleBlockCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        task = await temporal_service.get_task_or_raise(session, task_id)
        block = await temporal_service.create_schedule_block(
            session,
            task.workspace_id,
            task_id,
            starts_at=data.starts_at,
            ends_at=data.ends_at,
            all_day=data.all_day,
            status=data.status,
            source=data.source,
        )
        return await to_schedule_block_read(session, block)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/task-schedule-blocks/{block_id}", response_model=TaskScheduleBlockRead)
async def update_schedule_block(
    block_id: str,
    data: TaskScheduleBlockUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        block = await temporal_service.update_schedule_block(
            session,
            block_id,
            starts_at=data.starts_at,
            ends_at=data.ends_at,
            all_day=data.all_day,
            status=data.status,
            source=data.source,
        )
        return await to_schedule_block_read(session, block)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/task-schedule-blocks/{block_id}")
async def delete_schedule_block(
    block_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await temporal_service.delete_schedule_block(session, block_id)
        return {"status": "success", "block_id": block_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/initiatives/workspaces/{workspace_id}", response_model=InitiativeListResponse)
async def list_initiatives(
    workspace_id: str,
    session: AsyncSession = Depends(get_session),
):
    initiatives = await temporal_service.list_workspace_initiatives(session, workspace_id)
    return InitiativeListResponse(
        initiatives=[await to_initiative_read(session, initiative) for initiative in initiatives]
    )


@router.post("/initiatives/workspaces/{workspace_id}", response_model=InitiativeRead)
async def create_initiative(
    workspace_id: str,
    data: InitiativeCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        initiative = await temporal_service.create_initiative(
            session,
            workspace_id,
            title=data.title,
            description=data.description,
            color=data.color,
            status=data.status,
            target_date=data.target_date,
        )
        return await to_initiative_read(session, initiative)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/initiatives/{initiative_id}", response_model=InitiativeRead)
async def update_initiative(
    initiative_id: str,
    data: InitiativeUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        initiative = await temporal_service.update_initiative(
            session,
            initiative_id,
            title=data.title,
            description=data.description,
            color=data.color,
            status=data.status,
            target_date=data.target_date,
            target_date_provided="target_date" in data.model_fields_set,
        )
        return await to_initiative_read(session, initiative)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/initiatives/{initiative_id}")
async def delete_initiative(
    initiative_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await temporal_service.delete_initiative(session, initiative_id)
        return {"status": "success", "initiative_id": initiative_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
