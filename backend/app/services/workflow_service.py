import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import delete as sa_delete
from sqlalchemy import exists
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Task, TaskType, Widget, Workflow, WorkflowState, WorkflowTransition
from app.services.service_errors import ServiceNotFoundError


def _utcnow() -> datetime:
    return datetime.utcnow()


DEFAULT_REUSABLE_WORKFLOW_STATES = (
    {
        "name": "To Do",
        "color": "#64748b",
        "category": "pending",
    },
    {
        "name": "In Progress",
        "color": "#0ea5e9",
        "category": "active",
    },
)

SIMPLE_TASKS_WORKFLOW_NAME = "Simple Tasks"
SIMPLE_TASKS_WORKFLOW_SUFFIX = "::simple-tasks"
SIMPLE_TASKS_DEFAULT_STATES = (
    {
        "id_suffix": "todo",
        "name": "To Do",
        "color": "#64748b",
        "category": "pending",
    },
    {
        "id_suffix": "done",
        "name": "Done",
        "color": "#22c55e",
        "category": "done",
    },
)


def _clean_name(raw_name: str) -> str:
    name = raw_name.strip()
    if not name:
        raise ValueError("El nombre no puede estar vacío.")
    return name


def get_simple_tasks_workflow_id(workspace_id: str) -> str:
    return f"{workspace_id}{SIMPLE_TASKS_WORKFLOW_SUFFIX}"


def get_simple_tasks_state_id(workspace_id: str, state_suffix: str) -> str:
    return f"{get_simple_tasks_workflow_id(workspace_id)}::{state_suffix}"


async def ensure_simple_tasks_workflow(session: AsyncSession, workspace_id: str) -> Workflow:
    workflow_id = get_simple_tasks_workflow_id(workspace_id)
    workflow = await session.get(Workflow, workflow_id)
    now = _utcnow()

    if workflow is None:
        workflow = Workflow(
            id=workflow_id,
            workspace_id=workspace_id,
            name=SIMPLE_TASKS_WORKFLOW_NAME,
            created_at=now,
            updated_at=now,
        )
        session.add(workflow)

        created_states = []
        for position, state_definition in enumerate(SIMPLE_TASKS_DEFAULT_STATES):
            state = WorkflowState(
                id=get_simple_tasks_state_id(workspace_id, state_definition["id_suffix"]),
                workflow_id=workflow_id,
                name=state_definition["name"],
                color=state_definition["color"],
                position=position,
                category=state_definition["category"],
                created_at=now,
                updated_at=now,
            )
            session.add(state)
            created_states.append(state)

        for from_state in created_states:
            for to_state in created_states:
                if from_state.id == to_state.id:
                    continue
                session.add(
                    WorkflowTransition(
                        workflow_id=workflow_id,
                        from_state_id=from_state.id,
                        to_state_id=to_state.id,
                        created_at=now,
                        updated_at=now,
                    )
                )

        return workflow

    states = await list_workflow_states(session, workflow_id)
    if states:
        return workflow

    workflow.updated_at = now
    session.add(workflow)
    created_states = []
    for position, state_definition in enumerate(SIMPLE_TASKS_DEFAULT_STATES):
        state = WorkflowState(
            id=get_simple_tasks_state_id(workspace_id, state_definition["id_suffix"]),
            workflow_id=workflow_id,
            name=state_definition["name"],
            color=state_definition["color"],
            position=position,
            category=state_definition["category"],
            created_at=now,
            updated_at=now,
        )
        session.add(state)
        created_states.append(state)

    for from_state in created_states:
        for to_state in created_states:
            if from_state.id == to_state.id:
                continue
            session.add(
                WorkflowTransition(
                    workflow_id=workflow_id,
                    from_state_id=from_state.id,
                    to_state_id=to_state.id,
                    created_at=now,
                    updated_at=now,
                )
            )

    return workflow


async def get_workflow_or_raise(session: AsyncSession, workflow_id: str) -> Workflow:
    workflow = await session.get(Workflow, workflow_id)
    if workflow is None:
        raise ServiceNotFoundError("Workflow no encontrado.")
    return workflow


async def list_workflow_states(session: AsyncSession, workflow_id: str) -> list[WorkflowState]:
    result = await session.execute(
        select(WorkflowState)
        .where(WorkflowState.workflow_id == workflow_id)
        .order_by(WorkflowState.position.asc(), WorkflowState.created_at.asc())
    )
    return list(result.scalars().all())


async def list_workflow_transitions(session: AsyncSession, workflow_id: str) -> list[WorkflowTransition]:
    result = await session.execute(
        select(WorkflowTransition)
        .where(WorkflowTransition.workflow_id == workflow_id)
        .order_by(
            WorkflowTransition.from_state_id.asc(),
            WorkflowTransition.to_state_id.asc(),
            WorkflowTransition.created_at.asc(),
        )
    )
    return list(result.scalars().all())


async def is_implicit_workflow(session: AsyncSession, workflow_id: str) -> bool:
    board = await session.get(Widget, workflow_id)
    if not board or board.type != "kanban" or board.is_archived:
        return False

    board_config = board.config if isinstance(board.config, dict) else {}
    linked_workflow_id = board_config.get("workflowId")
    return not (isinstance(linked_workflow_id, str) and linked_workflow_id.strip())


async def get_implicit_board_widget(session: AsyncSession, workflow_id: str) -> Optional[Widget]:
    board = await session.get(Widget, workflow_id)
    if board and board.type == "kanban" and not board.is_archived:
        board_config = board.config if isinstance(board.config, dict) else {}
        linked_workflow_id = board_config.get("workflowId")
        if isinstance(linked_workflow_id, str) and linked_workflow_id.strip():
            return None
        return board
    return None


async def ensure_deletable_workflow(session: AsyncSession, workflow: Workflow) -> None:
    if await is_implicit_workflow(session, workflow.id):
        raise ValueError("Este workflow pertenece a un simple board activo. Archiva o elimina el board primero.")


async def sync_implicit_board_from_workflow(session: AsyncSession, workflow: Workflow) -> None:
    board = await get_implicit_board_widget(session, workflow.id)
    if board is None:
        return

    states = await list_workflow_states(session, workflow.id)
    board_config = board.config if isinstance(board.config, dict) else {}
    preserved_task_type_ids = board_config.get("taskTypeIds")
    preserved_tag_catalog = board_config.get("tagCatalog")
    completion_mode = "workflow_terminal" if any(state.category == "done" for state in states) else "manual"

    board.name = workflow.name
    board.updated_at = _utcnow()
    board.config = {
        "version": 6,
        "workflowId": None,
        "completionMode": completion_mode,
        "taskTypeIds": [
            value for value in preserved_task_type_ids
            if isinstance(value, str) and value.strip()
        ] if isinstance(preserved_task_type_ids, list) else [],
        "columnOrder": [state.id for state in states],
        "columns": {
            state.id: {
                "id": state.id,
                "title": state.name,
                "color": state.color,
                "kind": state.category,
            }
            for state in states
        },
        "tagCatalog": preserved_tag_catalog if isinstance(preserved_tag_catalog, list) else [],
    }
    session.add(board)


async def workflow_has_references(session: AsyncSession, workflow_id: str) -> bool:
    task_result = await session.execute(
        select(Task).where(Task.workflow_id == workflow_id)
    )
    if task_result.scalars().first() is not None:
        return True

    task_type_result = await session.execute(
        select(TaskType).where(TaskType.default_workflow_id == workflow_id)
    )
    return task_type_result.scalars().first() is not None


async def workflow_is_linked_from_boards(session: AsyncSession, workflow_id: str) -> bool:
    workflow = await session.get(Workflow, workflow_id)
    if workflow is None:
        return False

    result = await session.execute(
        select(Widget).where(
            Widget.workspace_id == workflow.workspace_id,
            Widget.type == "kanban",
        )
    )
    for widget in result.scalars().all():
        if not isinstance(widget, Widget):
            continue
        board_config = widget.config if isinstance(widget.config, dict) else {}
        linked_workflow_id = board_config.get("workflowId")
        if isinstance(linked_workflow_id, str) and linked_workflow_id.strip() == workflow_id:
            return True
    return False


async def delete_workflow_graph(session: AsyncSession, workflow: Workflow) -> None:
    transitions = await list_workflow_transitions(session, workflow.id)
    states = await list_workflow_states(session, workflow.id)
    for transition in transitions:
        await session.delete(transition)
    for state in states:
        await session.delete(state)
    await session.delete(workflow)


async def cleanup_workflow_for_archived_kanban(session: AsyncSession, board: Widget) -> str:
    if board.type != "kanban":
        return "not_kanban"

    board_config = board.config if isinstance(board.config, dict) else {}
    linked_workflow_id = board_config.get("workflowId")
    if isinstance(linked_workflow_id, str) and linked_workflow_id.strip() and linked_workflow_id.strip() != str(board.id):
        return "linked_reusable"

    workflow = await session.get(Workflow, str(board.id))
    if workflow is None:
        return "missing"

    if await workflow_has_references(session, workflow.id):
        return "preserved_reusable"

    await delete_workflow_graph(session, workflow)
    return "deleted"


async def serialize_workflow(session: AsyncSession, workflow: Workflow) -> dict:
    states = await list_workflow_states(session, workflow.id)
    transitions = await list_workflow_transitions(session, workflow.id)
    mode = "implicit" if await is_implicit_workflow(session, workflow.id) else "reusable"
    return {
        "id": workflow.id,
        "workspace_id": workflow.workspace_id,
        "name": workflow.name,
        "mode": mode,
        "states": states,
        "transitions": transitions,
        "created_at": workflow.created_at,
        "updated_at": workflow.updated_at,
    }


async def list_workspace_workflows(session: AsyncSession, workspace_id: str) -> list[Workflow]:
    result = await session.execute(
        select(Workflow)
        .where(Workflow.workspace_id == workspace_id)
        .order_by(Workflow.updated_at.desc(), Workflow.created_at.desc())
    )
    workflows = list(result.scalars().all())
    visible_workflows = []

    for workflow in workflows:
        source_board = await session.get(Widget, workflow.id)
        if source_board and source_board.type == "kanban" and source_board.is_archived:
            continue
        visible_workflows.append(workflow)

    return visible_workflows


async def create_workflow(session: AsyncSession, workspace_id: str, *, name: str) -> Workflow:
    now = _utcnow()
    workflow = Workflow(
        workspace_id=workspace_id,
        name=_clean_name(name),
        created_at=now,
        updated_at=now,
    )
    session.add(workflow)

    state_ids = []
    for position, default_state in enumerate(DEFAULT_REUSABLE_WORKFLOW_STATES):
        state = WorkflowState(
            id=str(uuid.uuid4()),
            workflow_id=workflow.id,
            name=default_state["name"],
            color=default_state["color"],
            position=position,
            category=default_state["category"],
            created_at=now,
            updated_at=now,
        )
        session.add(state)
        state_ids.append(state.id)

    for from_state_id in state_ids:
        for to_state_id in state_ids:
            if from_state_id == to_state_id:
                continue
            session.add(
                WorkflowTransition(
                    workflow_id=workflow.id,
                    from_state_id=from_state_id,
                    to_state_id=to_state_id,
                    created_at=now,
                    updated_at=now,
                )
            )

    await session.commit()
    await session.refresh(workflow)
    return workflow


async def create_reusable_workflow_from_columns(
    session: AsyncSession,
    workspace_id: str,
    *,
    name: str,
    columns: list[dict],
    transition_mode: str = "flexible",
) -> Workflow:
    now = _utcnow()
    workflow = Workflow(
        workspace_id=workspace_id,
        name=_clean_name(name),
        created_at=now,
        updated_at=now,
    )
    session.add(workflow)
    await session.flush()

    created_states = []
    for position, column in enumerate(columns):
        state = WorkflowState(
            id=str(uuid.uuid4()),
            workflow_id=workflow.id,
            name=_clean_name(str(column.get("title", ""))),
            color=str(column.get("color", "")).strip() or "#94a3b8",
            position=position,
            category=str(column.get("kind", "pending")).strip() or "pending",
            created_at=now,
            updated_at=now,
        )
        session.add(state)
        created_states.append(state)

    transition_pairs: set[tuple[str, str]] = set()
    if transition_mode == "strict" and len(created_states) > 2:
        active_states = [state for state in created_states if state.category != "cancelled"]
        cancelled_states = [state for state in created_states if state.category == "cancelled"]

        for index, state in enumerate(active_states):
            if index > 0:
                transition_pairs.add((state.id, active_states[index - 1].id))
            if index < len(active_states) - 1:
                transition_pairs.add((state.id, active_states[index + 1].id))
            for cancelled_state in cancelled_states:
                transition_pairs.add((state.id, cancelled_state.id))

        if active_states:
            first_active_state_id = active_states[0].id
            for cancelled_state in cancelled_states:
                transition_pairs.add((cancelled_state.id, first_active_state_id))
    else:
        for from_state in created_states:
            for to_state in created_states:
                if from_state.id == to_state.id:
                    continue
                transition_pairs.add((from_state.id, to_state.id))

    for from_state_id, to_state_id in sorted(transition_pairs):
        session.add(
            WorkflowTransition(
                workflow_id=workflow.id,
                from_state_id=from_state_id,
                to_state_id=to_state_id,
                created_at=now,
                updated_at=now,
            )
        )

    return workflow


async def update_workflow(session: AsyncSession, workflow_id: str, *, name: Optional[str] = None) -> Workflow:
    workflow = await get_workflow_or_raise(session, workflow_id)

    if name is not None:
        workflow.name = _clean_name(name)

    workflow.updated_at = _utcnow()
    session.add(workflow)
    await sync_implicit_board_from_workflow(session, workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def _reindex_states(session: AsyncSession, states: list[WorkflowState]) -> None:
    now = _utcnow()
    for position, state in enumerate(states):
        state.position = position
        state.updated_at = now
        session.add(state)


async def create_workflow_state(
    session: AsyncSession,
    workflow_id: str,
    *,
    state_id: Optional[str],
    name: str,
    color: str,
    position: Optional[int],
    category: str,
) -> Workflow:
    workflow = await get_workflow_or_raise(session, workflow_id)

    if state_id:
        existing_state = await session.get(WorkflowState, state_id)
        if existing_state is not None:
            raise ValueError("Ya existe un estado con ese id.")

    states = await list_workflow_states(session, workflow_id)
    insert_at = len(states) if position is None else max(0, min(position, len(states)))
    now = _utcnow()
    state = WorkflowState(
        id=state_id or str(uuid.uuid4()),
        workflow_id=workflow_id,
        name=_clean_name(name),
        color=color.strip() or "#94a3b8",
        position=insert_at,
        category=category,
        created_at=now,
        updated_at=now,
    )
    states.insert(insert_at, state)
    await _reindex_states(session, states)
    workflow.updated_at = now
    session.add(workflow)
    await sync_implicit_board_from_workflow(session, workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def update_workflow_state(
    session: AsyncSession,
    state_id: str,
    *,
    name: Optional[str] = None,
    color: Optional[str] = None,
    position: Optional[int] = None,
    category: Optional[str] = None,
) -> Workflow:
    state = await session.get(WorkflowState, state_id)
    if state is None:
        raise ServiceNotFoundError("Estado de workflow no encontrado.")

    workflow = await get_workflow_or_raise(session, state.workflow_id)

    if name is not None:
        state.name = _clean_name(name)
    if color is not None:
        state.color = color.strip() or "#94a3b8"
    if category is not None:
        state.category = category

    states = await list_workflow_states(session, workflow.id)
    target_state = next((item for item in states if item.id == state.id), None)
    if target_state is None:
        raise ServiceNotFoundError("Estado de workflow no encontrado.")

    if position is not None:
        states = [item for item in states if item.id != state.id]
        states.insert(max(0, min(position, len(states))), target_state)

    target_state.updated_at = _utcnow()
    await _reindex_states(session, states)
    workflow.updated_at = _utcnow()
    session.add(workflow)
    await sync_implicit_board_from_workflow(session, workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def delete_workflow_state(session: AsyncSession, state_id: str) -> Workflow:
    state = await session.get(WorkflowState, state_id)
    if state is None:
        raise ServiceNotFoundError("Estado de workflow no encontrado.")

    workflow = await get_workflow_or_raise(session, state.workflow_id)

    states = await list_workflow_states(session, workflow.id)
    if len(states) <= 1:
        raise ValueError("El workflow debe conservar al menos un estado.")

    await session.execute(
        sa_delete(WorkflowTransition).where(
            (WorkflowTransition.from_state_id == state_id) | (WorkflowTransition.to_state_id == state_id)
        )
    )
    delete_state_result = await session.execute(
        sa_delete(WorkflowState).where(
            WorkflowState.id == state_id,
            ~exists(select(Task.id).where(Task.current_state_id == state_id)),
        )
    )
    if delete_state_result.rowcount != 1:
        await session.rollback()
        task_result = await session.execute(
            select(Task).where(Task.current_state_id == state_id)
        )
        if task_result.scalars().first() is not None:
            raise ValueError("No se puede borrar un estado que ya está asignado a tareas.")
        raise ServiceNotFoundError("Estado de workflow no encontrado.")

    remaining_states = [item for item in states if item.id != state_id]
    await _reindex_states(session, remaining_states)
    workflow.updated_at = _utcnow()
    session.add(workflow)
    await sync_implicit_board_from_workflow(session, workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def _get_state_for_transition(session: AsyncSession, state_id: str, workflow_id: str) -> WorkflowState:
    state = await session.get(WorkflowState, state_id)
    if state is None or state.workflow_id != workflow_id:
        raise ValueError("Los estados de la transición deben pertenecer al workflow indicado.")
    return state


async def create_workflow_transition(
    session: AsyncSession,
    workflow_id: str,
    *,
    from_state_id: str,
    to_state_id: str,
) -> Workflow:
    workflow = await get_workflow_or_raise(session, workflow_id)

    if from_state_id == to_state_id:
        raise ValueError("La transición debe conectar dos estados distintos.")

    await _get_state_for_transition(session, from_state_id, workflow_id)
    await _get_state_for_transition(session, to_state_id, workflow_id)

    result = await session.execute(
        select(WorkflowTransition).where(
            WorkflowTransition.workflow_id == workflow_id,
            WorkflowTransition.from_state_id == from_state_id,
            WorkflowTransition.to_state_id == to_state_id,
        )
    )
    if result.scalars().first() is not None:
        raise ValueError("La transición ya existe.")

    now = _utcnow()
    transition = WorkflowTransition(
        workflow_id=workflow_id,
        from_state_id=from_state_id,
        to_state_id=to_state_id,
        created_at=now,
        updated_at=now,
    )
    session.add(transition)
    workflow.updated_at = now
    session.add(workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def update_workflow_transition(
    session: AsyncSession,
    transition_id: str,
    *,
    from_state_id: Optional[str] = None,
    to_state_id: Optional[str] = None,
) -> Workflow:
    transition = await session.get(WorkflowTransition, transition_id)
    if transition is None:
        raise ServiceNotFoundError("Transición de workflow no encontrada.")

    workflow = await get_workflow_or_raise(session, transition.workflow_id)

    next_from_state_id = from_state_id or transition.from_state_id
    next_to_state_id = to_state_id or transition.to_state_id
    if next_from_state_id == next_to_state_id:
        raise ValueError("La transición debe conectar dos estados distintos.")

    await _get_state_for_transition(session, next_from_state_id, workflow.id)
    await _get_state_for_transition(session, next_to_state_id, workflow.id)

    result = await session.execute(
        select(WorkflowTransition).where(
            WorkflowTransition.workflow_id == workflow.id,
            WorkflowTransition.from_state_id == next_from_state_id,
            WorkflowTransition.to_state_id == next_to_state_id,
            WorkflowTransition.id != transition_id,
        )
    )
    if result.scalars().first() is not None:
        raise ValueError("Ya existe otra transición con ese origen y destino.")

    transition.from_state_id = next_from_state_id
    transition.to_state_id = next_to_state_id
    transition.updated_at = _utcnow()
    session.add(transition)
    workflow.updated_at = _utcnow()
    session.add(workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def delete_workflow_transition(session: AsyncSession, transition_id: str) -> Workflow:
    transition = await session.get(WorkflowTransition, transition_id)
    if transition is None:
        raise ServiceNotFoundError("Transición de workflow no encontrada.")

    workflow = await get_workflow_or_raise(session, transition.workflow_id)

    await session.delete(transition)
    workflow.updated_at = _utcnow()
    session.add(workflow)
    await session.commit()
    await session.refresh(workflow)
    return workflow


async def delete_workflow(session: AsyncSession, workflow_id: str) -> None:
    workflow = await get_workflow_or_raise(session, workflow_id)
    await ensure_deletable_workflow(session, workflow)

    if await workflow_is_linked_from_boards(session, workflow_id):
        raise ValueError("No se puede borrar un workflow que todavía está enlazado a boards kanban.")

    if await workflow_has_references(session, workflow_id):
        raise ValueError("No se puede borrar un workflow que ya está asignado a tareas.")

    await delete_workflow_graph(session, workflow)
    await session.commit()
