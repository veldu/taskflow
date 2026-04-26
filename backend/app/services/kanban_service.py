from datetime import date, datetime
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import Initiative, Task, TaskType, Widget, Workflow, WorkflowState, WorkflowTransition
from app.services import workflow_service


class KanbanDomainError(Exception):
    pass


def _utcnow() -> datetime:
    return datetime.utcnow()


def get_board_workflow_id(board: Widget) -> str:
    config = board.config if isinstance(board.config, dict) else {}
    workflow_id = config.get("workflowId")
    if isinstance(workflow_id, str) and workflow_id.strip():
        return workflow_id.strip()
    return str(board.id)


def get_completion_mode_from_config(raw_config: Any) -> str:
    if isinstance(raw_config, dict) and raw_config.get("completionMode") == "workflow_terminal":
        return "workflow_terminal"
    return "manual"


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

    workflow_id = raw_config.get("workflowId")
    normalized_workflow_id = workflow_id.strip() if isinstance(workflow_id, str) and workflow_id.strip() else None

    raw_columns = raw_config.get("columns")
    columns: Dict[str, Dict[str, str]] = {}
    if isinstance(raw_columns, dict):
        for column_id, column in raw_columns.items():
            if not isinstance(column_id, str) or not isinstance(column, dict):
                continue
            title = column.get("title")
            color = column.get("color")
            kind = column.get("kind")
            columns[column_id] = {
                "id": column_id,
                "title": title if isinstance(title, str) and title.strip() else "Nueva columna",
                "color": color.strip() if isinstance(color, str) and color.strip() else "#94a3b8",
                "kind": kind if kind in {"pending", "active", "done", "cancelled"} else "pending",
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
        "version": 6,
        "workflowId": normalized_workflow_id,
        "completionMode": get_completion_mode_from_config(raw_config),
        "taskTypeIds": [
            value
            for value in raw_config.get("taskTypeIds", [])
            if isinstance(value, str) and value.strip()
        ] if isinstance(raw_config.get("taskTypeIds"), list) else [],
        "columnOrder": column_order,
        "columns": columns,
        "tagCatalog": tag_catalog,
    }


def serialize_workflow_state_to_column(state: WorkflowState) -> Dict[str, str]:
    return {
        "id": state.id,
        "title": state.name,
        "color": state.color,
        "kind": state.category,
    }


def resolve_task_completed_value(task: Task, workflow: Optional[Dict[str, Any]] = None) -> bool:
    if not workflow or workflow.get("completion_mode") != "workflow_terminal":
        return task.completed

    columns = workflow.get("columns", {})
    current_state = columns.get(task.current_state_id) or columns.get(task.column_id)
    if not isinstance(current_state, dict):
        return task.completed

    return current_state.get("kind") == "done"


def sync_task_completed_at(task: Task, was_completed: bool, now: datetime) -> None:
    if task.completed and not was_completed:
        task.completed_at = now
    elif not task.completed and was_completed:
        task.completed_at = None
    elif not task.completed:
        task.completed_at = None


async def get_workflow_completion_mode(
    session: AsyncSession,
    workspace_id: str,
    workflow_id: str,
) -> str:
    implicit_board = await session.get(Widget, workflow_id)
    if (
        implicit_board
        and implicit_board.workspace_id == workspace_id
        and implicit_board.type == "kanban"
        and not implicit_board.is_archived
    ):
        config = normalize_board_config(implicit_board.config)
        return get_completion_mode_from_config(config)

    states_result = await session.execute(
        select(WorkflowState).where(WorkflowState.workflow_id == workflow_id)
    )
    states = list(states_result.scalars().all())
    if any(state.category == "done" for state in states):
        return "workflow_terminal"
    return "manual"


async def resolve_task_completed_state(
    session: AsyncSession,
    task: Task,
    *,
    workflow: Optional[Dict[str, Any]] = None,
    completion_mode: Optional[str] = None,
) -> bool:
    resolved_completion_mode = (
        completion_mode
        or (workflow.get("completion_mode") if isinstance(workflow, dict) else None)
        or await get_workflow_completion_mode(session, task.workspace_id, task.workflow_id)
    )
    if resolved_completion_mode != "workflow_terminal":
        return task.completed

    state = await session.get(WorkflowState, task.current_state_id)
    if state is None or state.workflow_id != task.workflow_id:
        return task.completed

    return state.category == "done"


async def sync_task_completed_field(
    session: AsyncSession,
    task: Task,
    *,
    workflow: Optional[Dict[str, Any]] = None,
    completion_mode: Optional[str] = None,
) -> bool:
    task.completed = await resolve_task_completed_state(
        session,
        task,
        workflow=workflow,
        completion_mode=completion_mode,
    )
    return task.completed


async def build_board_config_from_reusable_workflow(
    session: AsyncSession,
    workflow: Workflow,
    board_config: Dict[str, Any],
) -> Dict[str, Any]:
    states_result = await session.execute(
        select(WorkflowState)
        .where(WorkflowState.workflow_id == workflow.id)
        .order_by(WorkflowState.position.asc(), WorkflowState.created_at.asc())
    )
    states = list(states_result.scalars().all())
    if not states:
        raise KanbanDomainError("El workflow reutilizable indicado no tiene estados.")

    completion_mode = "workflow_terminal" if any(state.category == "done" for state in states) else "manual"

    return {
        "version": 6,
        "workflowId": workflow.id,
        "completionMode": completion_mode,
        "taskTypeIds": board_config.get("taskTypeIds", []),
        "columnOrder": [state.id for state in states],
        "columns": {
            state.id: serialize_workflow_state_to_column(state)
            for state in states
        },
        "tagCatalog": board_config.get("tagCatalog", []),
    }


async def get_board_widget(session: AsyncSession, board_widget_id: str) -> Widget:
    widget = await session.get(Widget, board_widget_id)
    if not widget or widget.is_archived:
        raise KanbanDomainError("Board kanban no encontrado.")
    if widget.type != "kanban":
        raise KanbanDomainError("El widget indicado no es un kanban.")
    return widget


async def sync_board_workflow(
    session: AsyncSession,
    board: Widget,
    *,
    commit: bool = False,
) -> Dict[str, Any]:
    board_config = normalize_board_config(board.config)
    workflow_id = board_config["workflowId"] or str(board.id)

    if workflow_id != str(board.id):
        implicit_workflow = await session.get(Workflow, str(board.id))
        workflow = await session.get(Workflow, workflow_id)
        if workflow is None:
            board_config["workflowId"] = None
            board.config = board_config
            session.add(board)
        else:
            if workflow.workspace_id != board.workspace_id:
                raise KanbanDomainError("El workflow reutilizable pertenece a otro workspace.")

            if implicit_workflow is not None:
                if await workflow_service.workflow_has_references(session, implicit_workflow.id):
                    implicit_workflow.updated_at = now = _utcnow()
                    session.add(implicit_workflow)
                else:
                    await workflow_service.delete_workflow_graph(session, implicit_workflow)

            synced_config = await build_board_config_from_reusable_workflow(
                session,
                workflow,
                board_config,
            )
            if board.config != synced_config:
                board.config = synced_config
                session.add(board)

            if commit:
                await session.commit()
                await session.refresh(board)

            return synced_config

        workflow_id = str(board.id)

    if board_config["workflowId"] is not None:
        board_config["workflowId"] = None
        board.config = board_config
        session.add(board)

    workflow = await session.get(Workflow, workflow_id)
    now = _utcnow()
    if workflow is None:
        workflow = Workflow(
            id=workflow_id,
            workspace_id=board.workspace_id,
            name=board.name or "Workflow",
            created_at=now,
            updated_at=now,
        )
    else:
        workflow.workspace_id = board.workspace_id
        workflow.name = board.name or workflow.name
        workflow.updated_at = now
    session.add(workflow)

    result = await session.execute(
        select(WorkflowState).where(WorkflowState.workflow_id == workflow_id)
    )
    existing_states = {state.id: state for state in result.scalars().all()}
    active_state_ids = set()

    for position, column_id in enumerate(board_config["columnOrder"]):
        column = board_config["columns"][column_id]
        active_state_ids.add(column_id)
        state = existing_states.get(column_id)
        if state is None:
            state = WorkflowState(
                id=column_id,
                workflow_id=workflow_id,
                name=column["title"],
                color=column["color"],
                category=column["kind"],
                position=position,
                created_at=now,
                updated_at=now,
            )
        else:
            state.name = column["title"]
            state.color = column["color"]
            state.category = column["kind"]
            state.position = position
            state.updated_at = now
        session.add(state)

    for state_id, state in existing_states.items():
        if state_id not in active_state_ids:
            await session.delete(state)

    transitions_result = await session.execute(
        select(WorkflowTransition).where(WorkflowTransition.workflow_id == workflow_id)
    )
    existing_transitions = {
        (transition.from_state_id, transition.to_state_id): transition
        for transition in transitions_result.scalars().all()
    }
    new_state_ids = active_state_ids.difference(existing_states.keys())
    if not existing_transitions:
        desired_pairs = {
            (from_state_id, to_state_id)
            for from_state_id in active_state_ids
            for to_state_id in active_state_ids
            if from_state_id != to_state_id
        }
    else:
        desired_pairs = {
            pair for pair in existing_transitions.keys()
            if pair[0] in active_state_ids and pair[1] in active_state_ids and pair[0] != pair[1]
        }
        for new_state_id in new_state_ids:
            for target_state_id in active_state_ids:
                if new_state_id == target_state_id:
                    continue
                desired_pairs.add((new_state_id, target_state_id))
                desired_pairs.add((target_state_id, new_state_id))

    for from_state_id, to_state_id in desired_pairs:
        transition = existing_transitions.get((from_state_id, to_state_id))
        if transition is None:
            transition = WorkflowTransition(
                workflow_id=workflow_id,
                from_state_id=from_state_id,
                to_state_id=to_state_id,
                created_at=now,
                updated_at=now,
            )
        else:
            transition.updated_at = now
        session.add(transition)

    for pair, transition in existing_transitions.items():
        if (
            pair not in desired_pairs
            or pair[0] not in active_state_ids
            or pair[1] not in active_state_ids
        ):
            await session.delete(transition)

    if commit:
        await session.commit()
        await session.refresh(board)

    return board_config


async def list_allowed_transition_state_ids(
    session: AsyncSession,
    workflow_id: str,
    from_state_id: str,
) -> List[str]:
    result = await session.execute(
        select(WorkflowTransition.to_state_id)
        .where(
            WorkflowTransition.workflow_id == workflow_id,
            WorkflowTransition.from_state_id == from_state_id,
        )
    )
    return list(result.scalars().all())


async def get_workflow_presentation(
    session: AsyncSession,
    workspace_id: str,
    workflow_id: str,
) -> Dict[str, Any]:
    states_result = await session.execute(
        select(WorkflowState)
        .where(WorkflowState.workflow_id == workflow_id)
        .order_by(WorkflowState.position.asc(), WorkflowState.created_at.asc())
    )
    states = list(states_result.scalars().all())
    columns = {
        state.id: serialize_workflow_state_to_column(state)
        for state in states
    }
    column_order = [state.id for state in states]

    return {
        "id": workflow_id,
        "column_order": column_order,
        "columns": columns,
        "completion_mode": await get_workflow_completion_mode(session, workspace_id, workflow_id),
    }


async def can_transition_to(
    session: AsyncSession,
    workflow_id: str,
    from_state_id: str,
    to_state_id: str,
) -> bool:
    result = await session.execute(
        select(WorkflowTransition)
        .where(
            WorkflowTransition.workflow_id == workflow_id,
            WorkflowTransition.from_state_id == from_state_id,
            WorkflowTransition.to_state_id == to_state_id,
        )
    )
    return result.scalars().first() is not None


async def get_task(session: AsyncSession, task_id: str) -> Task:
    task = await session.get(Task, task_id)
    if not task:
        raise KanbanDomainError("Tarea kanban no encontrada.")
    return task


def assert_column_exists(board_config: Dict[str, Any], column_id: str) -> None:
    columns = board_config.get("columns", {})
    if column_id not in columns:
        raise KanbanDomainError("La columna indicada no existe en el board.")


async def assert_board_task_consistency(session: AsyncSession, task: Task, board: Widget) -> None:
    if task.workflow_id != get_board_workflow_id(board):
        raise KanbanDomainError("La tarea no pertenece al board indicado.")
    if task.workspace_id != board.workspace_id:
        raise KanbanDomainError("La tarea y el board no pertenecen al mismo workspace.")


async def list_tasks(session: AsyncSession, board_widget_id: str) -> List[Task]:
    board = await get_board_widget(session, board_widget_id)
    board_config = await sync_board_workflow(session, board)
    workflow_id = get_board_workflow_id(board)
    allowed_task_type_ids = [
        task_type_id
        for task_type_id in board_config.get("taskTypeIds", [])
        if isinstance(task_type_id, str) and task_type_id
    ]
    column_positions = {
        column_id: index for index, column_id in enumerate(board_config["columnOrder"])
    }

    result = await session.execute(
        select(Task)
        .where(Task.workflow_id == workflow_id)
        .order_by(Task.position.asc(), Task.created_at.asc())
    )
    tasks = list(result.scalars().all())

    if allowed_task_type_ids:
        allowed_task_type_id_set = set(allowed_task_type_ids)
        tasks = [
            task
            for task in tasks
            if task.task_type_id in allowed_task_type_id_set
        ]

    for task in tasks:
        await assert_board_task_consistency(session, task, board)
        assert_column_exists(board_config, task.current_state_id)

    return sorted(
        tasks,
        key=lambda task: (
            column_positions.get(task.current_state_id, len(column_positions)),
            task.position,
            task.created_at,
        ),
    )


async def _list_tasks_in_column(
    session: AsyncSession,
    workflow_id: str,
    column_id: str,
    *,
    exclude_task_id: Optional[str] = None,
) -> List[Task]:
    statement = (
        select(Task)
        .where(
            Task.workflow_id == workflow_id,
            Task.current_state_id == column_id,
        )
        .order_by(Task.position.asc(), Task.created_at.asc())
    )
    if exclude_task_id:
        statement = statement.where(Task.id != exclude_task_id)

    result = await session.execute(statement)
    return list(result.scalars().all())


async def compact_positions(
    session: AsyncSession,
    workflow_id: str,
    column_id: str,
    *,
    exclude_task_id: Optional[str] = None,
) -> List[Task]:
    tasks = await _list_tasks_in_column(
        session,
        workflow_id,
        column_id,
        exclude_task_id=exclude_task_id,
    )
    now = _utcnow()
    for index, task in enumerate(tasks):
        next_position = (index + 1) * 1000
        if task.position != next_position:
            task.position = next_position
            task.updated_at = now
            session.add(task)
    return tasks


def _compute_insert_position(tasks: List[Task], target_index: int) -> int:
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


def _position_collision(tasks: List[Task], target_index: int, new_position: int) -> bool:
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
    workflow_id: str,
    column_id: str,
    target_index: int,
    *,
    exclude_task_id: Optional[str] = None,
) -> int:
    tasks = await _list_tasks_in_column(
        session,
        workflow_id,
        column_id,
        exclude_task_id=exclude_task_id,
    )
    new_position = _compute_insert_position(tasks, target_index)
    if _position_collision(tasks, target_index, new_position):
        tasks = await compact_positions(
            session,
            workflow_id,
            column_id,
            exclude_task_id=exclude_task_id,
        )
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
    task_type_id: Optional[str] = None,
    initiative_id: Optional[str] = None,
    estimate_minutes: Optional[int] = None,
) -> Task:
    board = await get_board_widget(session, board_widget_id)
    board_config = await sync_board_workflow(session, board)
    workflow_id = get_board_workflow_id(board)
    allowed_task_type_ids = [
        value
        for value in board_config.get("taskTypeIds", [])
        if isinstance(value, str) and value
    ]
    assert_column_exists(board_config, column_id)
    clean_title = title.strip()
    if not clean_title:
        raise KanbanDomainError("El título de la tarea no puede estar vacío.")

    validated_task_type_id = task_type_id
    if validated_task_type_id is None and allowed_task_type_ids:
        validated_task_type_id = allowed_task_type_ids[0]

    if validated_task_type_id is not None:
        task_type = await session.get(TaskType, validated_task_type_id)
        if task_type is None or task_type.workspace_id != board.workspace_id:
            raise KanbanDomainError("El tipo de tarea indicado no pertenece al workspace.")
        if allowed_task_type_ids and validated_task_type_id not in allowed_task_type_ids:
            raise KanbanDomainError("El tipo de tarea indicado no está permitido en este board.")
        validated_task_type_id = task_type.id

    validated_initiative_id = initiative_id
    if validated_initiative_id is not None:
        initiative = await session.get(Initiative, validated_initiative_id)
        if initiative is None or initiative.workspace_id != board.workspace_id:
            raise KanbanDomainError("La initiative indicada no pertenece al workspace.")
        validated_initiative_id = initiative.id

    position = await _resolve_insert_position(
        session=session,
        workflow_id=workflow_id,
        column_id=column_id,
        target_index=len(await _list_tasks_in_column(session, workflow_id, column_id)),
    )
    now = _utcnow()
    task = Task(
        workspace_id=board.workspace_id,
        workflow_id=workflow_id,
        current_state_id=column_id,
        task_type_id=validated_task_type_id,
        initiative_id=validated_initiative_id,
        title=clean_title,
        description=description,
        due_date=due_date,
        tags=normalize_tags(tags),
        estimate_minutes=estimate_minutes,
        position=position,
        created_at=now,
        updated_at=now,
    )
    await sync_task_completed_field(
        session,
        task,
        completion_mode=get_completion_mode_from_config(board_config),
    )
    if task.completed:
        task.completed_at = now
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
    completed: Optional[bool] = None,
    due_date: Optional[date] = None,
    due_date_provided: bool = False,
    tags: Optional[List[Dict[str, str]]] = None,
    task_type_id: Optional[str] = None,
    task_type_id_provided: bool = False,
) -> Task:
    task = await get_task(session, task_id)
    was_completed = task.completed

    if title is not None:
        clean_title = title.strip()
        if not clean_title:
            raise KanbanDomainError("El título de la tarea no puede estar vacío.")
        task.title = clean_title
    if description is not None:
        task.description = description
    if completed is not None:
        task.completed = completed
    if due_date_provided:
        task.due_date = due_date
    if tags is not None:
        task.tags = normalize_tags(tags)
    if task_type_id_provided:
        if task_type_id is None:
            task.task_type_id = None
        else:
            next_task_type = await session.get(TaskType, task_type_id)
            if not next_task_type or next_task_type.workspace_id != task.workspace_id:
                raise KanbanDomainError("El tipo de tarea indicado no pertenece al workspace.")
            task.task_type_id = task_type_id

    now = _utcnow()
    await sync_task_completed_field(session, task)
    sync_task_completed_at(task, was_completed, now)
    task.updated_at = now
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return task


async def move_task(
    session: AsyncSession,
    task_id: str,
    target_column_id: str,
    target_index: int,
) -> Task:
    task = await get_task(session, task_id)
    was_completed = task.completed
    workflow_presentation = await get_workflow_presentation(
        session,
        task.workspace_id,
        task.workflow_id,
    )
    assert_column_exists(workflow_presentation, target_column_id)

    source_column_id = task.current_state_id
    if source_column_id != target_column_id:
        can_transition = await can_transition_to(
            session,
            task.workflow_id,
            source_column_id,
            target_column_id,
        )
        if not can_transition:
            raise KanbanDomainError("La transición solicitada no está permitida en este workflow.")
    next_position = await _resolve_insert_position(
        session=session,
        workflow_id=task.workflow_id,
        column_id=target_column_id,
        target_index=target_index,
        exclude_task_id=task.id,
    )
    task.current_state_id = target_column_id
    task.position = next_position

    now = _utcnow()
    await sync_task_completed_field(
        session,
        task,
        workflow=workflow_presentation,
        completion_mode=workflow_presentation.get("completion_mode"),
    )
    sync_task_completed_at(task, was_completed, now)
    task.updated_at = now
    session.add(task)
    await session.commit()

    if source_column_id != target_column_id:
        await compact_positions(session, task.workflow_id, source_column_id)
        await session.commit()

    await session.refresh(task)
    return task


async def delete_task(session: AsyncSession, task_id: str) -> None:
    task = await get_task(session, task_id)
    source_column_id = task.current_state_id

    await session.delete(task)
    await session.commit()
    await compact_positions(session, task.workflow_id, source_column_id)
    await session.commit()


async def assert_column_can_be_deleted(session: AsyncSession, board_widget_id: str, column_id: str) -> None:
    board = await get_board_widget(session, board_widget_id)
    tasks = await _list_tasks_in_column(session, get_board_workflow_id(board), column_id)
    if tasks:
        raise KanbanDomainError("No se puede borrar una columna que todavía contiene tareas.")
