from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_session
from app.schemas.workflow import (
    WorkflowCreate,
    WorkflowListResponse,
    WorkflowRead,
    WorkflowStateCreate,
    WorkflowStateUpdate,
    WorkflowTransitionCreate,
    WorkflowTransitionUpdate,
    WorkflowUpdate,
)
from app.services import workflow_service
from app.services.service_errors import ServiceNotFoundError

router = APIRouter()


async def to_workflow_read(session: AsyncSession, workflow) -> WorkflowRead:
    return WorkflowRead.model_validate(await workflow_service.serialize_workflow(session, workflow))


@router.get("/workspaces/{workspace_id}", response_model=WorkflowListResponse)
async def list_workflows_for_workspace(
    workspace_id: str,
    session: AsyncSession = Depends(get_session),
):
    workflows = await workflow_service.list_workspace_workflows(session, workspace_id)
    return WorkflowListResponse(workflows=[await to_workflow_read(session, workflow) for workflow in workflows])


@router.post("/workspaces/{workspace_id}", response_model=WorkflowRead)
async def create_workflow(
    workspace_id: str,
    data: WorkflowCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.create_workflow(session, workspace_id, name=data.name)
        return await to_workflow_read(session, workflow)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{workflow_id}", response_model=WorkflowRead)
async def get_workflow(
    workflow_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.get_workflow_or_raise(session, workflow_id)
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/{workflow_id}", response_model=WorkflowRead)
async def update_workflow(
    workflow_id: str,
    data: WorkflowUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.update_workflow(session, workflow_id, name=data.name)
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{workflow_id}")
async def delete_workflow(
    workflow_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        await workflow_service.delete_workflow(session, workflow_id)
        return {"status": "success", "workflow_id": workflow_id}
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{workflow_id}/states", response_model=WorkflowRead)
async def create_workflow_state(
    workflow_id: str,
    data: WorkflowStateCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.create_workflow_state(
            session,
            workflow_id,
            state_id=data.id,
            name=data.name,
            color=data.color,
            position=data.position,
            category=data.category,
        )
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/states/{state_id}", response_model=WorkflowRead)
async def update_workflow_state(
    state_id: str,
    data: WorkflowStateUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.update_workflow_state(
            session,
            state_id,
            name=data.name,
            color=data.color,
            position=data.position,
            category=data.category,
        )
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/states/{state_id}", response_model=WorkflowRead)
async def delete_workflow_state(
    state_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.delete_workflow_state(session, state_id)
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{workflow_id}/transitions", response_model=WorkflowRead)
async def create_workflow_transition(
    workflow_id: str,
    data: WorkflowTransitionCreate,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.create_workflow_transition(
            session,
            workflow_id,
            from_state_id=data.from_state_id,
            to_state_id=data.to_state_id,
        )
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/transitions/{transition_id}", response_model=WorkflowRead)
async def update_workflow_transition(
    transition_id: str,
    data: WorkflowTransitionUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.update_workflow_transition(
            session,
            transition_id,
            from_state_id=data.from_state_id,
            to_state_id=data.to_state_id,
        )
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/transitions/{transition_id}", response_model=WorkflowRead)
async def delete_workflow_transition(
    transition_id: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        workflow = await workflow_service.delete_workflow_transition(session, transition_id)
        return await to_workflow_read(session, workflow)
    except ServiceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
