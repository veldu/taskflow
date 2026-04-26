from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any, Awaitable, Callable, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Widget, WorkflowState, WorkflowTransition
from app.features.orchestrator.errors import SemanticValidationError
from app.features.orchestrator.support import (
    build_kanban_tags,
    build_widget_config,
    build_widget_layout,
    generate_kanban_column_id,
    get_default_widget_name,
)
from app.schemas.tools import (
    ArchiveWidgetTool,
    ConfigureCalendarTool,
    ConfigureKanbanTool,
    ConfigureChecklistTool,
    ConfigureClockTool,
    ConfigureTrackerTool,
    ConfigureWorkflowBuilderTool,
    ConfigureTaskListTool,
    ControlClockTool,
    CreateWidgetTool,
    ManageCalendarEventTool,
    ManageChecklistItemTool,
    ManageInitiativeTool,
    ManageKanbanColumnTool,
    ManageTaskScheduleBlockTool,
    ManageTaskTypeTool,
    ManageTaskTimeTool,
    ManageTaskTool,
    ManageWorkflowStateTool,
    ManageWorkflowTool,
    ManageWorkflowTransitionTool,
    RenameWidgetTool,
    RestoreWidgetTool,
    TransitionTaskTool,
    UpdateNoteContentTool,
)
from app.services import kanban_service, task_service, task_type_service, temporal_service, workflow_service
from app.services.widget_lifecycle import archive_widget as archive_widget_record


@dataclass
class OrchestratorExecutionContext:
    session: AsyncSession
    workspace_id: str
    viewport_center: Optional[Dict[str, float]]
    user_timezone: Optional[str]
    get_widgets: Callable[[AsyncSession, str, bool], Awaitable[List[Widget]]]
    resolve_target: Callable[[Optional[str], Optional[str], List[Widget]], Widget]
    get_widget_by_id: Callable[[AsyncSession, str, str, Optional[str]], Awaitable[Widget]]


def _utcnow() -> datetime:
    return datetime.utcnow()


def _resolve_user_zone(timezone_name: Optional[str]) -> ZoneInfo:
    try:
        return ZoneInfo(timezone_name or "UTC")
    except Exception:
        return ZoneInfo("UTC")


def _local_now_for_user(timezone_name: Optional[str]) -> datetime:
    return datetime.now(_resolve_user_zone(timezone_name)).replace(tzinfo=None)


def _parse_iso_date(value: Optional[str]) -> Optional[date]:
    if value is None:
        return None
    clean_value = value.strip()
    if not clean_value:
        return None
    try:
        return date.fromisoformat(clean_value)
    except ValueError as exc:
        raise SemanticValidationError("La fecha indicada debe seguir el formato YYYY-MM-DD.") from exc


def _parse_iso_datetime(
    value: Optional[str],
    *,
    default_now: bool = False,
    user_timezone: Optional[str] = None,
) -> Optional[datetime]:
    if value is None:
        return _local_now_for_user(user_timezone) if default_now else None

    clean_value = value.strip()
    if not clean_value:
        return _local_now_for_user(user_timezone) if default_now else None

    normalized = clean_value.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise SemanticValidationError("La fecha y hora indicada debe ser un datetime ISO válido.") from exc

    if parsed.tzinfo is not None and parsed.utcoffset() is not None:
        return parsed.astimezone(_resolve_user_zone(user_timezone)).replace(tzinfo=None)
    return parsed


def _resolve_time_range(
    starts_at_raw: Optional[str],
    ends_at_raw: Optional[str],
    *,
    default_now: bool = False,
    default_duration: timedelta = timedelta(hours=1),
    user_timezone: Optional[str] = None,
) -> tuple:
    starts_at = _parse_iso_datetime(starts_at_raw, default_now=default_now, user_timezone=user_timezone)
    if starts_at is None:
        raise SemanticValidationError("Hace falta una fecha/hora de inicio válida para esta operación.")
    ends_at = _parse_iso_datetime(ends_at_raw, user_timezone=user_timezone)
    if ends_at is None:
        ends_at = starts_at + default_duration
    if ends_at <= starts_at:
        raise SemanticValidationError("La fecha de fin debe ser posterior al inicio.")
    return starts_at, ends_at


def _require_widget_id(widget_id: Optional[str], widget_type: str) -> str:
    if not widget_id:
        raise SemanticValidationError(f"Falta el widget {widget_type} objetivo para esta operación.")
    return widget_id


def _ensure_widget_type(widget: Widget, expected_types: List[str]) -> None:
    if widget.type not in expected_types:
        raise SemanticValidationError(
            f"El widget objetivo no es compatible con esta tool. Tipos válidos: {', '.join(expected_types)}."
        )


def _ensure_workspace_entity(entity: Any, workspace_id: str, label: str) -> None:
    if getattr(entity, "workspace_id", None) != workspace_id:
        raise SemanticValidationError(f"{label} no pertenece al workspace actual.")


def _default_kanban_column_kind(position: int) -> str:
    if position == 0:
        return "pending"
    if position == 1:
        return "active"
    return "pending"


def _coerce_checklist_items(raw_items: Any) -> List[Dict[str, Any]]:
    if not isinstance(raw_items, list):
        return []
    items: List[Dict[str, Any]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        item_id = item.get("id")
        label = item.get("label")
        completed = item.get("completed")
        if not isinstance(item_id, str) or not isinstance(label, str):
            continue
        items.append({
            "id": item_id,
            "label": label,
            "completed": bool(completed),
        })
    return items


def _is_reusable_workflow_board(kanban_config: Dict[str, Any]) -> bool:
    workflow_id = kanban_config.get("workflowId")
    return isinstance(workflow_id, str) and bool(workflow_id.strip())


def _ensure_simple_board_for_structure_changes(kanban_config: Dict[str, Any]) -> None:
    if _is_reusable_workflow_board(kanban_config):
        raise SemanticValidationError(
            "Este kanban usa un workflow reutilizable cerrado. Puedes mover y crear tareas aquí, "
            "pero la estructura del flujo se edita desde Workflow Builder, no desde el board."
        )


def serialize_calendar_event(event: Any) -> Dict[str, Any]:
    return {
        "id": event.id,
        "workspace_id": event.workspace_id,
        "title": event.title,
        "description": event.description,
        "starts_at": event.starts_at.isoformat(),
        "ends_at": event.ends_at.isoformat(),
        "all_day": event.all_day,
        "timezone": event.timezone,
        "color": event.color,
        "location": event.location,
        "status": event.status,
        "created_at": event.created_at.isoformat(),
        "updated_at": event.updated_at.isoformat(),
    }


async def serialize_initiative_for_client(
    session: AsyncSession,
    initiative: Any,
) -> Dict[str, Any]:
    return await temporal_service.serialize_initiative(session, initiative)


async def serialize_workflow_for_client(
    session: AsyncSession,
    workflow: Any,
) -> Dict[str, Any]:
    return await workflow_service.serialize_workflow(session, workflow)


def serialize_task_type_for_client(task_type: Any) -> Dict[str, Any]:
    return {
        "id": task_type.id,
        "workspace_id": task_type.workspace_id,
        "name": task_type.name,
        "icon": task_type.icon,
        "color": task_type.color,
        "default_workflow_id": task_type.default_workflow_id,
        "created_at": task_type.created_at.isoformat(),
        "updated_at": task_type.updated_at.isoformat(),
    }


def serialize_kanban_task(
    task: Any,
    *,
    workflow: Optional[Dict[str, Any]] = None,
    allowed_transition_state_ids: Optional[List[str]] = None,
    completed: Optional[bool] = None,
) -> Dict[str, Any]:
    if hasattr(task, "model_dump"):
        return task.model_dump()

    workflow_id = str(getattr(task, "workflow_id", ""))
    current_state_id = str(getattr(task, "current_state_id", "") or getattr(task, "column_id", ""))
    column_id = str(getattr(task, "column_id", "") or current_state_id)
    fallback_workflow = workflow or {
        "id": workflow_id,
        "column_order": [current_state_id] if current_state_id else [],
        "columns": (
            {
                current_state_id: {
                    "id": current_state_id,
                    "title": "Current state",
                    "color": "#94a3b8",
                    "kind": "pending",
                }
            }
            if current_state_id
            else {}
        ),
        "completion_mode": "manual",
    }

    return {
        "id": task.id,
        "workspace_id": task.workspace_id,
        "board_widget_id": getattr(task, "board_widget_id", workflow_id),
        "column_id": column_id,
        "current_state_id": current_state_id,
        "workflow_id": workflow_id,
        "task_type_id": getattr(task, "task_type_id", None),
        "initiative_id": getattr(task, "initiative_id", None),
        "allowed_transition_state_ids": (
            allowed_transition_state_ids
            if allowed_transition_state_ids is not None
            else getattr(task, "allowed_transition_state_ids", [])
        ),
        "title": task.title,
        "description": task.description,
        "completed": completed if completed is not None else getattr(task, "completed", False),
        "due_date": task.due_date.isoformat() if task.due_date else None,
        "tags": task.tags,
        "estimate_minutes": getattr(task, "estimate_minutes", None),
        "tracked_minutes": getattr(task, "tracked_minutes", 0),
        "workflow": fallback_workflow,
        "position": task.position,
        "created_at": task.created_at.isoformat(),
        "updated_at": task.updated_at.isoformat(),
    }


async def serialize_kanban_task_for_client(
    session: AsyncSession,
    task: Any,
) -> Dict[str, Any]:
    allowed_transition_state_ids = await kanban_service.list_allowed_transition_state_ids(
        session,
        task.workflow_id,
        task.current_state_id,
    )
    workflow = await kanban_service.get_workflow_presentation(
        session,
        task.workspace_id,
        task.workflow_id,
    )
    completed = kanban_service.resolve_task_completed_value(task, workflow)
    return serialize_kanban_task(
        task,
        workflow=workflow,
        allowed_transition_state_ids=allowed_transition_state_ids,
        completed=completed,
    )


async def execute_tool(tool: Any, context: OrchestratorExecutionContext) -> List[Dict[str, Any]]:
    if isinstance(tool, CreateWidgetTool):
        return await handle_create_widget(tool, context)
    if isinstance(tool, ArchiveWidgetTool):
        return await handle_archive_widget(tool, context)
    if isinstance(tool, RestoreWidgetTool):
        return await handle_restore_widget(tool, context)
    if isinstance(tool, RenameWidgetTool):
        return await handle_rename_widget(tool, context)
    if isinstance(tool, UpdateNoteContentTool):
        return await handle_note_update(tool, context)
    if isinstance(tool, ManageChecklistItemTool):
        return await handle_checklist_item(tool, context)
    if isinstance(tool, ConfigureChecklistTool):
        return await handle_checklist_config(tool, context)
    if isinstance(tool, ConfigureClockTool):
        return await handle_clock_config(tool, context)
    if isinstance(tool, ControlClockTool):
        return await handle_clock_control(tool, context)
    if isinstance(tool, ManageKanbanColumnTool):
        return await handle_kanban_column(tool, context)
    if isinstance(tool, ConfigureKanbanTool):
        return await handle_kanban_config(tool, context)
    if isinstance(tool, ConfigureTrackerTool):
        return await handle_tracker_config(tool, context)
    if isinstance(tool, ManageInitiativeTool):
        return await handle_initiative(tool, context)
    if isinstance(tool, ConfigureWorkflowBuilderTool):
        return await handle_workflow_builder_config(tool, context)
    if isinstance(tool, ManageWorkflowTool):
        return await handle_workflow(tool, context)
    if isinstance(tool, ManageWorkflowStateTool):
        return await handle_workflow_state(tool, context)
    if isinstance(tool, ManageWorkflowTransitionTool):
        return await handle_workflow_transition(tool, context)
    if isinstance(tool, ManageTaskTypeTool):
        return await handle_task_type(tool, context)
    if isinstance(tool, ManageTaskTool):
        return await handle_task(tool, context)
    if isinstance(tool, TransitionTaskTool):
        return await handle_task_transition(tool, context)
    if isinstance(tool, ConfigureTaskListTool):
        return await handle_task_list_config(tool, context)
    if isinstance(tool, ManageCalendarEventTool):
        return await handle_calendar_event(tool, context)
    if isinstance(tool, ConfigureCalendarTool):
        return await handle_calendar_config(tool, context)
    if isinstance(tool, ManageTaskTimeTool):
        return await handle_task_time(tool, context)
    if isinstance(tool, ManageTaskScheduleBlockTool):
        return await handle_task_schedule_block(tool, context)
    return []


async def handle_create_widget(
    tool: CreateWidgetTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    session = context.session
    layout = build_widget_layout(tool.widget_type, context.viewport_center)
    widget_config = build_widget_config(
        tool.widget_type,
        tool.initial_content,
        getattr(tool, "initial_columns", None),
    )
    default_name = get_default_widget_name(tool.widget_type)
    new_widget = Widget(
        name=tool.widget_name or default_name,
        type=tool.widget_type,
        workspace_id=context.workspace_id,
        config=widget_config,
        layout=layout,
    )
    session.add(new_widget)
    await session.commit()
    if tool.widget_type == "kanban":
        await kanban_service.sync_board_workflow(session, new_widget, commit=True)
    await session.refresh(new_widget)
    return [
        {
            "operation": "CREATE",
            "widget_id": str(new_widget.id),
            "patch": {
                "type": tool.widget_type,
                "title": new_widget.name,
                "config": new_widget.config,
                "content": tool.initial_content or "",
                "layout": new_widget.layout,
            },
        }
    ]


async def handle_archive_widget(
    tool: ArchiveWidgetTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widgets = await context.get_widgets(context.session, context.workspace_id, False)
    if tool.apply_to_all:
        for widget in widgets:
            if widget.type == tool.widget_type:
                await archive_widget_record(widget, context.session)
        return [
            {
                "operation": "BULK_ARCHIVE",
                "widget_id": "",
                "patch": {"type": tool.widget_type},
            }
        ]

    widget = context.resolve_target(getattr(tool, "widget_id", None), tool.widget_name, widgets)
    widget = await archive_widget_record(widget, context.session)
    return [{"operation": "ARCHIVE", "widget_id": str(widget.id), "patch": {}}]


async def handle_restore_widget(
    tool: RestoreWidgetTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    archived = await context.get_widgets(context.session, context.workspace_id, True)
    if tool.apply_to_all:
        for widget in archived:
            if widget.type == tool.widget_type:
                widget.is_archived = False
                context.session.add(widget)
        await context.session.commit()
        return [
            {
                "operation": "BULK_RESTORE",
                "widget_id": "",
                "patch": {"type": tool.widget_type},
            }
        ]

    if getattr(tool, "widget_id", None) or tool.widget_name:
        try:
            widget = context.resolve_target(getattr(tool, "widget_id", None), tool.widget_name, archived)
        except SemanticValidationError:
            if archived:
                widget = archived[0]
            else:
                raise
    else:
        if not archived:
            raise SemanticValidationError("No hay elementos archivados para restaurar.")
        widget = archived[0]

    widget.is_archived = False
    context.session.add(widget)
    await context.session.commit()
    await context.session.refresh(widget)
    return [
        {
            "operation": "RESTORE",
            "widget_id": str(widget.id),
            "patch": {
                "type": widget.type,
                "title": widget.name,
                "config": widget.config,
                "content": widget.config.get("content", ""),
                "layout": widget.layout,
            },
        }
    ]


async def handle_rename_widget(
    tool: RenameWidgetTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widgets = await context.get_widgets(context.session, context.workspace_id, False)
    widget = context.resolve_target(getattr(tool, "widget_id", None), tool.widget_name, widgets)
    widget.name = tool.new_name
    context.session.add(widget)
    await context.session.commit()
    return [
        {
            "operation": "UPDATE",
            "widget_id": str(widget.id),
            "patch": {"title": tool.new_name},
        }
    ]


async def handle_note_update(
    tool: UpdateNoteContentTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widgets = await context.get_widgets(context.session, context.workspace_id, False)
    widget = context.resolve_target(getattr(tool, "widget_id", None), tool.widget_name, widgets)

    new_config = dict(widget.config)
    current_text = new_config.get("content", "")
    if tool.action == "clear":
        new_text = ""
    elif tool.action == "append":
        new_text = current_text + "\n" + tool.content if current_text else tool.content
    else:
        new_text = tool.content

    new_config["content"] = new_text
    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [
        {
            "operation": "UPDATE",
            "widget_id": str(widget.id),
            "patch": {"content": new_text},
        }
    ]


async def handle_checklist_item(
    tool: ManageChecklistItemTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "checklist"),
        "checklist",
    )
    new_config = dict(widget.config)
    items = _coerce_checklist_items(new_config.get("items"))

    if tool.action == "create":
        if not tool.label or not tool.label.strip():
            raise SemanticValidationError("Para crear un item de checklist hace falta un texto.")
        items.append(
            {
                "id": generate_kanban_column_id(),
                "label": tool.label.strip(),
                "completed": False,
            }
        )
    elif tool.action == "clear_completed":
        items = [item for item in items if not item.get("completed", False)]
    else:
        item_index = next((index for index, item in enumerate(items) if item["id"] == tool.item_id), -1)
        if item_index < 0:
            raise SemanticValidationError("El item de checklist indicado no existe.")
        if tool.action == "edit":
            if not tool.label or not tool.label.strip():
                raise SemanticValidationError("Para editar un item de checklist hace falta un texto.")
            items[item_index]["label"] = tool.label.strip()
        elif tool.action == "delete":
            items.pop(item_index)
        elif tool.action == "toggle":
            next_completed = tool.completed if tool.completed is not None else (not items[item_index]["completed"])
            items[item_index]["completed"] = bool(next_completed)
        else:
            if tool.target_index is None:
                raise SemanticValidationError("Para reordenar un item de checklist hace falta `target_index`.")
            moved_item = items.pop(item_index)
            bounded_index = max(0, min(tool.target_index, len(items)))
            items.insert(bounded_index, moved_item)

    new_config["items"] = items
    if "showTodayTasks" not in new_config:
        new_config["showTodayTasks"] = False
    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_checklist_config(
    tool: ConfigureChecklistTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "checklist"),
        "checklist",
    )
    new_config = dict(widget.config)
    new_config["showTodayTasks"] = tool.show_today_tasks
    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_clock_config(
    tool: ConfigureClockTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "clock"),
        "clock",
    )
    new_config = dict(widget.config)

    if tool.mode is not None:
        new_config["mode"] = tool.mode
        new_config["countdownRunning"] = False
        new_config["countdownTargetAt"] = None
        new_config["stopwatchRunning"] = False
        new_config["stopwatchStartedAt"] = None
        new_config["pomodoroRunning"] = False
        new_config["pomodoroTargetAt"] = None
        if tool.mode == "pomodoro":
            new_config["pomodoroPhase"] = "focus"

    if tool.countdown_duration_minutes is not None:
        new_config["countdownDurationMs"] = tool.countdown_duration_minutes * 60 * 1000
        new_config["countdownRunning"] = False
        new_config["countdownTargetAt"] = None

    if tool.pomodoro_focus_minutes is not None:
        new_config["pomodoroFocusMinutes"] = tool.pomodoro_focus_minutes
        new_config["pomodoroRunning"] = False
        new_config["pomodoroTargetAt"] = None
        new_config["pomodoroPhase"] = "focus"

    if tool.pomodoro_break_minutes is not None:
        new_config["pomodoroBreakMinutes"] = tool.pomodoro_break_minutes
        new_config["pomodoroRunning"] = False
        new_config["pomodoroTargetAt"] = None
        new_config["pomodoroPhase"] = "focus"

    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_clock_control(
    tool: ControlClockTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "clock"),
        "clock",
    )
    new_config = dict(widget.config)
    now = _utcnow()
    mode = new_config.get("mode", "current_time")

    if mode == "current_time":
        raise SemanticValidationError("El modo current_time no admite start, pause o reset.")

    if mode == "countdown":
        remaining_ms = int(new_config.get("countdownDurationMs", 0) or 0)
        target_at = new_config.get("countdownTargetAt")
        if new_config.get("countdownRunning") and isinstance(target_at, str):
            try:
                remaining_ms = max(0, int((_parse_iso_datetime(target_at) - now).total_seconds() * 1000))
            except Exception:
                remaining_ms = int(new_config.get("countdownDurationMs", 0) or 0)
        if tool.action == "start":
            new_config["countdownRunning"] = True
            new_config["countdownTargetAt"] = (now + timedelta(milliseconds=remaining_ms)).isoformat()
        elif tool.action == "pause":
            new_config["countdownRunning"] = False
            new_config["countdownTargetAt"] = None
            new_config["countdownDurationMs"] = remaining_ms
        else:
            new_config["countdownRunning"] = False
            new_config["countdownTargetAt"] = None
    elif mode == "stopwatch":
        started_at = _parse_iso_datetime(new_config.get("stopwatchStartedAt")) if new_config.get("stopwatchStartedAt") else None
        elapsed_ms = int(new_config.get("stopwatchElapsedMs", 0) or 0)
        if new_config.get("stopwatchRunning") and started_at is not None:
            elapsed_ms += max(0, int((now - started_at).total_seconds() * 1000))
        if tool.action == "start":
            new_config["stopwatchRunning"] = True
            new_config["stopwatchStartedAt"] = now.isoformat()
            new_config["stopwatchElapsedMs"] = elapsed_ms
        elif tool.action == "pause":
            new_config["stopwatchRunning"] = False
            new_config["stopwatchStartedAt"] = None
            new_config["stopwatchElapsedMs"] = elapsed_ms
        else:
            new_config["stopwatchRunning"] = False
            new_config["stopwatchStartedAt"] = None
            new_config["stopwatchElapsedMs"] = 0
    else:
        phase = new_config.get("pomodoroPhase", "focus")
        duration_minutes = int(
            new_config.get("pomodoroFocusMinutes", 25)
            if phase == "focus"
            else new_config.get("pomodoroBreakMinutes", 5)
        )
        if tool.action == "start":
            new_config["pomodoroRunning"] = True
            new_config["pomodoroTargetAt"] = (now + timedelta(minutes=duration_minutes)).isoformat()
        elif tool.action == "pause":
            new_config["pomodoroRunning"] = False
            new_config["pomodoroTargetAt"] = None
        else:
            new_config["pomodoroRunning"] = False
            new_config["pomodoroTargetAt"] = None
            new_config["pomodoroPhase"] = "focus"
            new_config["pomodoroCompletedCycles"] = 0

    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_kanban_column(
    tool: ManageKanbanColumnTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "kanban"),
        "kanban",
    )
    kanban_config = kanban_service.normalize_board_config(widget.config)
    _ensure_simple_board_for_structure_changes(kanban_config)
    columns = kanban_config["columns"]
    column_order = kanban_config["columnOrder"]

    if tool.action == "create":
        if not tool.title or not tool.title.strip():
            raise SemanticValidationError("Para crear una columna kanban se requiere un título.")
        column_id = generate_kanban_column_id()
        insert_at = len(column_order) if tool.position is None else max(0, min(tool.position, len(column_order)))
        columns[column_id] = {
            "id": column_id,
            "title": tool.title.strip(),
            "color": "#94a3b8",
            "kind": _default_kanban_column_kind(insert_at),
        }
        column_order.insert(insert_at, column_id)
    elif tool.action == "update":
        if not tool.column_id or tool.column_id not in columns:
            raise SemanticValidationError("La columna kanban objetivo no existe para actualizar.")
        if tool.title is not None:
            if not tool.title.strip():
                raise SemanticValidationError("Si actualizas el título de una columna kanban, no puede quedar vacío.")
            columns[tool.column_id]["title"] = tool.title.strip()
        if tool.kind is not None:
            columns[tool.column_id]["kind"] = tool.kind
        if tool.color is not None:
            clean_color = tool.color.strip()
            if not clean_color:
                raise SemanticValidationError("Si actualizas el color de una columna kanban, debe ser un valor no vacío.")
            columns[tool.column_id]["color"] = clean_color
        if tool.title is None and tool.kind is None and tool.color is None:
            raise SemanticValidationError("No hay cambios de columna para aplicar.")
    elif tool.action == "delete":
        if not tool.column_id or tool.column_id not in columns:
            raise SemanticValidationError("La columna kanban objetivo no existe para borrar.")
        await kanban_service.assert_column_can_be_deleted(context.session, str(widget.id), tool.column_id)
        del columns[tool.column_id]
        kanban_config["columnOrder"] = [
            column_id for column_id in column_order if column_id != tool.column_id
        ]
        if not kanban_config["columnOrder"]:
            raise SemanticValidationError("Un tablero kanban debe conservar al menos una columna.")
    else:
        if not tool.column_id or tool.column_id not in columns:
            raise SemanticValidationError("La columna kanban objetivo no existe para reordenar.")
        if tool.position is None:
            raise SemanticValidationError("Para reordenar una columna kanban se requiere una posición destino.")
        next_order = [column_id for column_id in column_order if column_id != tool.column_id]
        insert_at = max(0, min(tool.position, len(next_order)))
        next_order.insert(insert_at, tool.column_id)
        kanban_config["columnOrder"] = next_order

    widget.config = kanban_config
    context.session.add(widget)
    await kanban_service.sync_board_workflow(context.session, widget)
    await context.session.commit()
    await context.session.refresh(widget)
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_kanban_config(
    tool: ConfigureKanbanTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "kanban"),
        "kanban",
    )
    kanban_config = kanban_service.normalize_board_config(widget.config)

    if tool.completion_mode is not None:
        _ensure_simple_board_for_structure_changes(kanban_config)
        kanban_config["completionMode"] = tool.completion_mode
    if tool.task_type_ids is not None:
        kanban_config["taskTypeIds"] = tool.task_type_ids

    widget.config = kanban_config
    context.session.add(widget)
    await kanban_service.sync_board_workflow(context.session, widget)
    await context.session.commit()
    await context.session.refresh(widget)
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def _resolve_task_context_widget(
    context: OrchestratorExecutionContext,
    widget_id: Optional[str],
) -> Widget:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(widget_id, "de contexto"),
        None,
    )
    _ensure_widget_type(widget, ["kanban", "task_list"])
    return widget


async def _resolve_initiative_context_widget(
    context: OrchestratorExecutionContext,
    widget_id: Optional[str],
) -> Widget:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(widget_id, "de épicas"),
        None,
    )
    _ensure_widget_type(widget, ["epic_overview"])
    return widget


async def _resolve_workflow_builder_widget(
    context: OrchestratorExecutionContext,
    widget_id: Optional[str],
) -> Widget:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(widget_id, "workflow_builder"),
        None,
    )
    _ensure_widget_type(widget, ["workflow_builder"])
    return widget


async def _resolve_builder_target_workflow_id(
    context: OrchestratorExecutionContext,
    widget: Widget,
    workflow_id: Optional[str],
) -> str:
    if workflow_id and workflow_id.strip():
        return workflow_id.strip()

    widget_config = widget.config if isinstance(widget.config, dict) else {}
    selected_workflow_id = widget_config.get("selectedWorkflowId")
    if isinstance(selected_workflow_id, str) and selected_workflow_id.strip():
        return selected_workflow_id.strip()

    workflows = await workflow_service.list_workspace_workflows(context.session, context.workspace_id)
    reusable_workflows = []
    for workflow in workflows:
        if not await workflow_service.is_implicit_workflow(context.session, workflow.id):
            reusable_workflows.append(workflow)
    if len(reusable_workflows) == 1:
        return reusable_workflows[0].id

    raise SemanticValidationError(
        "Hace falta indicar qué workflow del Workflow Builder quieres modificar."
    )


async def _ensure_reusable_workflow_target(
    context: OrchestratorExecutionContext,
    workflow_id: str,
) -> Any:
    workflow = await workflow_service.get_workflow_or_raise(context.session, workflow_id)
    if workflow.workspace_id != context.workspace_id:
        raise SemanticValidationError("El workflow indicado no pertenece al workspace actual.")
    if await workflow_service.is_implicit_workflow(context.session, workflow.id):
        raise SemanticValidationError(
            "Ese workflow es implícito de un simple board y aquí debe tratarse como read-only. "
            "Edita el board simple o trabaja con un workflow reutilizable."
        )
    return workflow


async def _validate_workspace_task_ids(
    context: OrchestratorExecutionContext,
    task_ids: Optional[List[str]],
) -> List[str]:
    if task_ids is None:
        return []

    validated_ids: List[str] = []
    seen = set()
    for task_id in task_ids:
        if not isinstance(task_id, str):
            continue
        clean_task_id = task_id.strip()
        if not clean_task_id or clean_task_id in seen:
            continue
        await temporal_service.get_task_for_workspace(context.session, context.workspace_id, clean_task_id)
        validated_ids.append(clean_task_id)
        seen.add(clean_task_id)
    return validated_ids


async def _link_tasks_to_initiative(
    context: OrchestratorExecutionContext,
    task_ids: List[str],
    initiative_id: Optional[str],
) -> List[Dict[str, Any]]:
    task_mutations: List[Dict[str, Any]] = []
    for task_id in task_ids:
        task = await task_service.update_task(
            context.session,
            task_id,
            initiative_id=initiative_id,
            initiative_id_provided=True,
        )
        task_mutations.append(
            {
                "operation": "KANBAN_TASK_UPDATED",
                "widget_id": str(task.workflow_id),
                "patch": {"task": await serialize_kanban_task_for_client(context.session, task)},
            }
        )
    return task_mutations


async def handle_task(
    tool: ManageTaskTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_task_context_widget(context, tool.widget_id)
    tags = build_kanban_tags(tool.tags)
    due_date = _parse_iso_date(tool.due_date)

    if tool.action == "create":
        if widget.type == "kanban":
            kanban_config = kanban_service.normalize_board_config(widget.config)
            target_column_id = tool.column_id or (kanban_config["columnOrder"][0] if kanban_config["columnOrder"] else None)
            if not target_column_id or target_column_id not in kanban_config["columns"]:
                raise SemanticValidationError("No se pudo resolver la columna destino para crear la tarea.")
            task = await kanban_service.create_task(
                session=context.session,
                board_widget_id=str(widget.id),
                column_id=target_column_id,
                title=tool.title or "Nueva tarea",
                description=tool.description or "",
                due_date=due_date,
                tags=tags,
                task_type_id=tool.task_type_id,
                initiative_id=tool.initiative_id,
                estimate_minutes=tool.estimate_minutes,
            )
        else:
            filters = widget.config.get("filters", {}) if isinstance(widget.config, dict) else {}
            workflow_ids = filters.get("workflowIds") if isinstance(filters.get("workflowIds"), list) else []
            task_type_ids = filters.get("taskTypeIds") if isinstance(filters.get("taskTypeIds"), list) else []
            initiative_ids = filters.get("initiativeIds") if isinstance(filters.get("initiativeIds"), list) else []
            resolved_workflow_id = tool.workflow_id or (workflow_ids[0] if len(workflow_ids) == 1 else None)
            resolved_task_type_id = tool.task_type_id or (task_type_ids[0] if len(task_type_ids) == 1 else None)
            resolved_initiative_id = tool.initiative_id or (initiative_ids[0] if len(initiative_ids) == 1 else None)
            task = await task_service.create_task(
                context.session,
                context.workspace_id,
                title=tool.title or "Nueva tarea",
                description=tool.description or "",
                due_date=due_date,
                tags=tags,
                workflow_id=resolved_workflow_id,
                task_type_id=resolved_task_type_id,
                initiative_id=resolved_initiative_id,
                estimate_minutes=tool.estimate_minutes,
            )
        return [
            {
                "operation": "KANBAN_TASK_CREATED",
                "widget_id": str(widget.id),
                "patch": {"task": await serialize_kanban_task_for_client(context.session, task)},
            }
        ]

    if not tool.task_id:
        raise SemanticValidationError("La tarea objetivo no existe para esta operación.")

    await temporal_service.get_task_for_workspace(context.session, context.workspace_id, tool.task_id)

    if tool.action == "update":
        task = await task_service.update_task(
            context.session,
            tool.task_id,
            title=tool.title,
            description=tool.description,
            completed=tool.completed,
            due_date=None if tool.due_date_clear else due_date,
            due_date_provided=tool.due_date is not None or tool.due_date_clear,
            tags=tags,
            initiative_id=None if tool.initiative_id_clear else tool.initiative_id,
            initiative_id_provided=tool.initiative_id is not None or tool.initiative_id_clear,
            task_type_id=None if tool.task_type_id_clear else tool.task_type_id,
            task_type_id_provided=tool.task_type_id is not None or tool.task_type_id_clear,
            estimate_minutes=tool.estimate_minutes,
        )
        return [
            {
                "operation": "KANBAN_TASK_UPDATED",
                "widget_id": str(widget.id),
                "patch": {"task": await serialize_kanban_task_for_client(context.session, task)},
            }
        ]

    await kanban_service.delete_task(context.session, tool.task_id)
    return [
        {
            "operation": "KANBAN_TASK_DELETED",
            "widget_id": str(widget.id),
            "patch": {"task_id": tool.task_id},
        }
    ]


async def handle_workflow_builder_config(
    tool: ConfigureWorkflowBuilderTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_workflow_builder_widget(context, tool.widget_id)
    new_config = dict(widget.config) if isinstance(widget.config, dict) else {"version": 1}

    if tool.clear_selected_workflow:
        new_config["selectedWorkflowId"] = None
    if tool.selected_workflow_id is not None:
        workflow = await workflow_service.get_workflow_or_raise(context.session, tool.selected_workflow_id)
        if workflow.workspace_id != context.workspace_id:
            raise SemanticValidationError("El workflow indicado no pertenece al workspace actual.")
        new_config["selectedWorkflowId"] = workflow.id

    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    await context.session.refresh(widget)
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_workflow(
    tool: ManageWorkflowTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_workflow_builder_widget(context, tool.widget_id)

    if tool.action == "create":
        workflow = await workflow_service.create_workflow(
            context.session,
            context.workspace_id,
            name=tool.name or "New Workflow",
        )
        new_config = dict(widget.config) if isinstance(widget.config, dict) else {"version": 1}
        new_config["selectedWorkflowId"] = workflow.id
        widget.config = new_config
        context.session.add(widget)
        await context.session.commit()
        await context.session.refresh(widget)
        return [
            {
                "operation": "WORKFLOW_UPSERT",
                "widget_id": str(widget.id),
                "patch": {"workflow": await serialize_workflow_for_client(context.session, workflow)},
            },
            {
                "operation": "UPDATE",
                "widget_id": str(widget.id),
                "patch": {"config": widget.config},
            },
        ]

    if not tool.workflow_id:
        raise SemanticValidationError("Hace falta indicar el workflow objetivo para esta operación.")

    workflow = await _ensure_reusable_workflow_target(context, tool.workflow_id)

    if tool.action == "update":
        workflow = await workflow_service.update_workflow(
            context.session,
            workflow.id,
            name=tool.name,
        )
        return [
            {
                "operation": "WORKFLOW_UPSERT",
                "widget_id": str(widget.id),
                "patch": {"workflow": await serialize_workflow_for_client(context.session, workflow)},
            }
        ]

    await workflow_service.delete_workflow(context.session, workflow.id)
    new_config = dict(widget.config) if isinstance(widget.config, dict) else {"version": 1}
    if new_config.get("selectedWorkflowId") == workflow.id:
        new_config["selectedWorkflowId"] = None
        widget.config = new_config
        context.session.add(widget)
        await context.session.commit()
        await context.session.refresh(widget)
        return [
            {
                "operation": "WORKFLOW_DELETED",
                "widget_id": str(widget.id),
                "patch": {"workflow_id": workflow.id},
            },
            {
                "operation": "UPDATE",
                "widget_id": str(widget.id),
                "patch": {"config": widget.config},
            },
        ]

    return [
        {
            "operation": "WORKFLOW_DELETED",
            "widget_id": str(widget.id),
            "patch": {"workflow_id": workflow.id},
        }
    ]


async def handle_workflow_state(
    tool: ManageWorkflowStateTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_workflow_builder_widget(context, tool.widget_id)

    if tool.action == "delete":
        if not tool.state_id:
            raise SemanticValidationError("Hace falta indicar el estado objetivo para borrar.")
        state = await context.session.get(WorkflowState, tool.state_id)
        if state is None:
            raise SemanticValidationError("El estado objetivo no existe.")
        await _ensure_reusable_workflow_target(context, state.workflow_id)
        workflow = await workflow_service.delete_workflow_state(context.session, tool.state_id)
    else:
        workflow_id = await _resolve_builder_target_workflow_id(context, widget, tool.workflow_id)
        await _ensure_reusable_workflow_target(context, workflow_id)
        if tool.action == "create":
            workflow = await workflow_service.create_workflow_state(
                context.session,
                workflow_id,
                state_id=None,
                name=tool.name or "New State",
                color=(tool.color or "#94a3b8"),
                position=tool.position,
                category=tool.category or "pending",
            )
        else:
            if not tool.state_id:
                raise SemanticValidationError("Hace falta indicar el estado objetivo para actualizar.")
            state = await context.session.get(WorkflowState, tool.state_id)
            if state is None:
                raise SemanticValidationError("El estado objetivo no existe.")
            await _ensure_reusable_workflow_target(context, state.workflow_id)
            workflow = await workflow_service.update_workflow_state(
                context.session,
                tool.state_id,
                name=tool.name,
                color=tool.color,
                position=tool.position,
                category=tool.category,
            )

    return [
        {
            "operation": "WORKFLOW_UPSERT",
            "widget_id": str(widget.id),
            "patch": {"workflow": await serialize_workflow_for_client(context.session, workflow)},
        }
    ]


async def handle_workflow_transition(
    tool: ManageWorkflowTransitionTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_workflow_builder_widget(context, tool.widget_id)

    if tool.action == "delete":
        if not tool.transition_id:
            raise SemanticValidationError("Hace falta indicar la transición objetivo para borrar.")
        transition = await context.session.get(WorkflowTransition, tool.transition_id)
        if transition is None:
            raise SemanticValidationError("La transición objetivo no existe.")
        await _ensure_reusable_workflow_target(context, transition.workflow_id)
        workflow = await workflow_service.delete_workflow_transition(context.session, tool.transition_id)
    elif tool.action == "create":
        workflow_id = await _resolve_builder_target_workflow_id(context, widget, tool.workflow_id)
        await _ensure_reusable_workflow_target(context, workflow_id)
        if not tool.from_state_id or not tool.to_state_id:
            raise SemanticValidationError("Para crear una transición hacen falta estado origen y destino.")
        workflow = await workflow_service.create_workflow_transition(
            context.session,
            workflow_id,
            from_state_id=tool.from_state_id,
            to_state_id=tool.to_state_id,
        )
    else:
        if not tool.transition_id:
            raise SemanticValidationError("Hace falta indicar la transición objetivo para actualizar.")
        transition = await context.session.get(WorkflowTransition, tool.transition_id)
        if transition is None:
            raise SemanticValidationError("La transición objetivo no existe.")
        await _ensure_reusable_workflow_target(context, transition.workflow_id)
        workflow = await workflow_service.update_workflow_transition(
            context.session,
            tool.transition_id,
            from_state_id=tool.from_state_id,
            to_state_id=tool.to_state_id,
        )

    return [
        {
            "operation": "WORKFLOW_UPSERT",
            "widget_id": str(widget.id),
            "patch": {"workflow": await serialize_workflow_for_client(context.session, workflow)},
        }
    ]


async def handle_task_type(
    tool: ManageTaskTypeTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_workflow_builder_widget(context, tool.widget_id)

    if tool.action == "create":
        task_type = await task_type_service.create_task_type(
            context.session,
            context.workspace_id,
            name=tool.name or "New Task Type",
            icon=tool.icon or "square",
            color=tool.color or "#64748b",
            default_workflow_id=tool.default_workflow_id,
        )
        return [
            {
                "operation": "TASK_TYPE_UPSERT",
                "widget_id": str(widget.id),
                "patch": {"task_type": serialize_task_type_for_client(task_type)},
            }
        ]

    if not tool.task_type_id:
        raise SemanticValidationError("Hace falta indicar el task type objetivo para esta operación.")

    task_type = await task_type_service.get_task_type_or_raise(context.session, tool.task_type_id)
    _ensure_workspace_entity(task_type, context.workspace_id, "El task type indicado")

    if tool.action == "update":
        task_type = await task_type_service.update_task_type(
            context.session,
            tool.task_type_id,
            name=tool.name,
            icon=tool.icon,
            color=tool.color,
            default_workflow_id=None if tool.default_workflow_id_clear else tool.default_workflow_id,
            default_workflow_id_provided=tool.default_workflow_id is not None or tool.default_workflow_id_clear,
        )
        return [
            {
                "operation": "TASK_TYPE_UPSERT",
                "widget_id": str(widget.id),
                "patch": {"task_type": serialize_task_type_for_client(task_type)},
            }
        ]

    await task_type_service.delete_task_type(context.session, tool.task_type_id)
    return [
        {
            "operation": "TASK_TYPE_DELETED",
            "widget_id": str(widget.id),
            "patch": {"task_type_id": tool.task_type_id},
        }
    ]


async def handle_initiative(
    tool: ManageInitiativeTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_initiative_context_widget(context, tool.widget_id)
    target_date = _parse_iso_date(tool.target_date)
    task_ids_to_link = await _validate_workspace_task_ids(context, tool.task_ids_to_link)
    task_ids_to_unlink = await _validate_workspace_task_ids(context, tool.task_ids_to_unlink)

    overlap = set(task_ids_to_link).intersection(task_ids_to_unlink)
    if overlap:
        raise SemanticValidationError("No se puede asignar y desasignar la misma tarea en la misma operación de épica.")

    if tool.action == "create":
        initiative = await temporal_service.create_initiative(
            context.session,
            context.workspace_id,
            title=tool.title or "Nueva épica",
            description=tool.description or "",
            color=None,
            status=tool.status or "active",
            target_date=target_date,
        )
        mutations = [
            {
                "operation": "INITIATIVE_CREATED",
                "widget_id": str(widget.id),
                "patch": {"initiative": await serialize_initiative_for_client(context.session, initiative)},
            }
        ]
        mutations.extend(await _link_tasks_to_initiative(context, task_ids_to_link, initiative.id))
        return mutations

    if not tool.initiative_id:
        raise SemanticValidationError("Hace falta indicar la épica objetivo para esta operación.")

    initiative = await temporal_service.get_initiative_or_raise(context.session, tool.initiative_id)
    _ensure_workspace_entity(initiative, context.workspace_id, "La épica indicada")

    if tool.action == "update":
        initiative = await temporal_service.update_initiative(
            context.session,
            tool.initiative_id,
            title=tool.title,
            description=tool.description,
            status=tool.status,
            target_date=None if tool.target_date_clear else target_date,
            target_date_provided=tool.target_date is not None or tool.target_date_clear,
        )
        mutations = [
            {
                "operation": "INITIATIVE_UPDATED",
                "widget_id": str(widget.id),
                "patch": {"initiative": await serialize_initiative_for_client(context.session, initiative)},
            }
        ]
        mutations.extend(await _link_tasks_to_initiative(context, task_ids_to_unlink, None))
        mutations.extend(await _link_tasks_to_initiative(context, task_ids_to_link, initiative.id))
        return mutations

    linked_tasks = [
        task
        for task in await task_service.list_workspace_tasks(context.session, context.workspace_id)
        if task.initiative_id == tool.initiative_id
    ]
    await temporal_service.delete_initiative(context.session, tool.initiative_id)
    mutations = [
        {
            "operation": "INITIATIVE_DELETED",
            "widget_id": str(widget.id),
            "patch": {"initiative_id": tool.initiative_id},
        }
    ]
    for task in linked_tasks:
        mutations.append(
            {
                "operation": "KANBAN_TASK_UPDATED",
                "widget_id": str(task.workflow_id),
                "patch": {"task": await serialize_kanban_task_for_client(context.session, task)},
            }
        )
    return mutations


async def handle_task_transition(
    tool: TransitionTaskTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await _resolve_task_context_widget(context, tool.widget_id)
    if widget.type == "kanban":
        kanban_config = kanban_service.normalize_board_config(widget.config)
        if tool.target_state_id not in kanban_config["columns"]:
            raise SemanticValidationError("La columna destino de la tarea no existe en el kanban enfocado.")

    task = await task_service.update_task(
        context.session,
        tool.task_id,
        current_state_id=tool.target_state_id,
    )
    return [
        {
            "operation": "KANBAN_TASK_MOVED",
            "widget_id": str(widget.id),
            "patch": {"task": await serialize_kanban_task_for_client(context.session, task)},
        }
    ]


async def handle_task_list_config(
    tool: ConfigureTaskListTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "task_list"),
        "task_list",
    )
    new_config = dict(widget.config)
    filters = dict(new_config.get("filters", {}))

    if tool.sort is not None:
        new_config["sort"] = tool.sort
    if tool.workflow_ids is not None:
        filters["workflowIds"] = tool.workflow_ids
    if tool.task_type_ids is not None:
        filters["taskTypeIds"] = tool.task_type_ids
    if tool.initiative_ids is not None:
        filters["initiativeIds"] = tool.initiative_ids
    if tool.state_types is not None:
        filters["stateTypes"] = tool.state_types
    if tool.state_id is not None:
        filters["stateId"] = tool.state_id
    if tool.clear_state_id:
        filters["stateId"] = None
    if tool.tag_ids is not None:
        filters["tagIds"] = tool.tag_ids
    if tool.completion is not None:
        filters["completion"] = tool.completion
    if tool.date is not None:
        filters["date"] = tool.date

    new_config["filters"] = filters
    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_calendar_event(
    tool: ManageCalendarEventTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "calendar"),
        "calendar",
    )

    if tool.action == "create":
        default_duration = timedelta(days=1) if bool(tool.all_day) else timedelta(hours=1)
        starts_at, ends_at = _resolve_time_range(
            tool.starts_at,
            tool.ends_at,
            default_now=True,
            default_duration=default_duration,
            user_timezone=context.user_timezone,
        )
        event = await temporal_service.create_event(
            context.session,
            context.workspace_id,
            title=tool.title or "New event",
            description=tool.description or "",
            starts_at=starts_at,
            ends_at=ends_at,
            all_day=bool(tool.all_day),
            timezone=tool.timezone or context.user_timezone or "UTC",
            color=tool.color,
            location=tool.location,
            status=tool.status or "confirmed",
        )
        return [
            {
                "operation": "CALENDAR_EVENT_CREATED",
                "widget_id": str(widget.id),
                "patch": {"event": serialize_calendar_event(event)},
            }
        ]

    if not tool.event_id:
        raise SemanticValidationError("El evento objetivo no existe para esta operación.")

    event = await temporal_service.get_event_or_raise(context.session, tool.event_id)
    _ensure_workspace_entity(event, context.workspace_id, "El evento indicado")

    if tool.action == "update":
        event = await temporal_service.update_event(
            context.session,
            tool.event_id,
            title=tool.title,
            description=tool.description,
            starts_at=_parse_iso_datetime(tool.starts_at, user_timezone=context.user_timezone) if tool.starts_at is not None else None,
            ends_at=_parse_iso_datetime(tool.ends_at, user_timezone=context.user_timezone) if tool.ends_at is not None else None,
            all_day=tool.all_day,
            timezone=tool.timezone,
            color=tool.color,
            location=tool.location,
            status=tool.status,
        )
        return [
            {
                "operation": "CALENDAR_EVENT_UPDATED",
                "widget_id": str(widget.id),
                "patch": {"event": serialize_calendar_event(event)},
            }
        ]

    await temporal_service.delete_event(context.session, tool.event_id)
    return [
        {
            "operation": "CALENDAR_EVENT_DELETED",
            "widget_id": str(widget.id),
            "patch": {"event_id": tool.event_id},
        }
    ]


async def handle_calendar_config(
    tool: ConfigureCalendarTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "calendar"),
        "calendar",
    )
    new_config = dict(widget.config)
    filters = dict(new_config.get("filters", {}))

    if tool.view is not None:
        new_config["view"] = "three_day" if tool.view == "day" else tool.view
    if tool.focus_date is not None:
        new_config["focusDate"] = tool.focus_date
    if tool.clear_focus_date:
        new_config["focusDate"] = None
    if tool.visible_layers is not None:
        new_config["visibleLayers"] = tool.visible_layers
    if tool.workflow_ids is not None:
        filters["workflowIds"] = tool.workflow_ids
    if tool.task_type_ids is not None:
        filters["taskTypeIds"] = tool.task_type_ids
    if tool.initiative_ids is not None:
        filters["initiativeIds"] = tool.initiative_ids
    if tool.include_completed_tasks is not None:
        filters["includeCompletedTasks"] = tool.include_completed_tasks
    if tool.show_weekends is not None:
        new_config["showWeekends"] = tool.show_weekends

    new_config["filters"] = filters
    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_task_time(
    tool: ManageTaskTimeTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "de tiempo"),
        None,
    )
    _ensure_widget_type(widget, ["tracker", "calendar"])

    tracker_config = dict(widget.config) if isinstance(widget.config, dict) else {"version": 1}
    selected_task_id = tracker_config.get("selectedTaskId") if isinstance(tracker_config.get("selectedTaskId"), str) else None

    if tool.action in {"start", "play", "switch"}:
        resolved_task_id = tool.task_id or (selected_task_id if widget.type == "tracker" else None)
        if not resolved_task_id:
            raise SemanticValidationError("Hace falta una tarea para iniciar el tracker. Asigna una tarea primero o indícala en la acción.")
        entry = await temporal_service.create_time_entry(
            context.session,
            context.workspace_id,
            resolved_task_id,
            started_at=_parse_iso_datetime(tool.started_at, default_now=True, user_timezone=context.user_timezone),
            ended_at=None,
            source="tracker",
            notes=tool.notes or "",
            metadata={"origin_widget_type": widget.type},
        )
        mutations = [
            {
                "operation": "TIME_ENTRY_SYNCED",
                "widget_id": str(widget.id),
                "patch": {
                    "entry": await temporal_service.serialize_time_entry(context.session, entry),
                    "active_time_entry": await temporal_service.serialize_time_entry(context.session, entry),
                },
            },
        ]
        if widget.type == "tracker" and tracker_config.get("selectedTaskId") != resolved_task_id:
            tracker_config["selectedTaskId"] = resolved_task_id
            widget.config = tracker_config
            context.session.add(widget)
            await context.session.commit()
            await context.session.refresh(widget)
            mutations.append(
                {
                    "operation": "UPDATE",
                    "widget_id": str(widget.id),
                    "patch": {"config": widget.config},
                }
            )
        return mutations

    if tool.action == "log_manual":
        if not tool.task_id:
            raise SemanticValidationError("Hace falta una tarea para registrar tiempo manual.")
        started_at = _parse_iso_datetime(tool.started_at, default_now=True, user_timezone=context.user_timezone)
        ended_at = _parse_iso_datetime(tool.ended_at, user_timezone=context.user_timezone)
        if ended_at is None:
            raise SemanticValidationError("Para registrar tiempo manual hace falta `ended_at`.")
        entry = await temporal_service.create_time_entry(
            context.session,
            context.workspace_id,
            tool.task_id,
            started_at=started_at,
            ended_at=ended_at,
            source="manual",
            notes=tool.notes or "",
            metadata={"origin_widget_type": widget.type},
        )
        return [
            {
                "operation": "TIME_ENTRY_SYNCED",
                "widget_id": str(widget.id),
                "patch": {
                    "entry": await temporal_service.serialize_time_entry(context.session, entry),
                    "active_time_entry": None,
                },
            }
        ]

    target_entry = None
    if tool.entry_id:
        target_entry = await temporal_service.get_time_entry_or_raise(context.session, tool.entry_id)
        _ensure_workspace_entity(target_entry, context.workspace_id, "La entrada de tiempo indicada")
    else:
        target_entry = await temporal_service.get_active_time_entry_for_workspace(context.session, context.workspace_id)

    if target_entry is None:
        raise SemanticValidationError("No hay una entrada de tiempo activa para detener.")

    entry = await temporal_service.update_time_entry(
        context.session,
        target_entry.id,
        ended_at=_parse_iso_datetime(tool.ended_at, default_now=True, user_timezone=context.user_timezone),
        ended_at_provided=True,
    )
    return [
        {
            "operation": "TIME_ENTRY_SYNCED",
            "widget_id": str(widget.id),
            "patch": {
                "entry": await temporal_service.serialize_time_entry(context.session, entry),
                "active_time_entry": None,
            },
        }
    ]


async def handle_tracker_config(
    tool: ConfigureTrackerTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "tracker"),
        "tracker",
    )

    new_config = dict(widget.config) if isinstance(widget.config, dict) else {"version": 1}

    if tool.clear_task_id:
        new_config["selectedTaskId"] = None
    if tool.task_id is not None:
        task = await temporal_service.get_task_for_workspace(context.session, context.workspace_id, tool.task_id)
        new_config["selectedTaskId"] = task.id

    widget.config = new_config
    context.session.add(widget)
    await context.session.commit()
    await context.session.refresh(widget)
    return [{"operation": "UPDATE", "widget_id": str(widget.id), "patch": {"config": widget.config}}]


async def handle_task_schedule_block(
    tool: ManageTaskScheduleBlockTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session,
        context.workspace_id,
        _require_widget_id(tool.widget_id, "calendar"),
        "calendar",
    )

    if tool.action == "create":
        if not tool.task_id:
            raise SemanticValidationError("Hace falta una tarea para planificar tiempo en el calendario.")
        default_duration = timedelta(days=1) if bool(tool.all_day) else timedelta(hours=1)
        starts_at, ends_at = _resolve_time_range(
            tool.starts_at,
            tool.ends_at,
            default_now=True,
            default_duration=default_duration,
            user_timezone=context.user_timezone,
        )
        block = await temporal_service.create_schedule_block(
            context.session,
            context.workspace_id,
            tool.task_id,
            starts_at=starts_at,
            ends_at=ends_at,
            all_day=bool(tool.all_day),
            status=tool.status or "planned",
            source=tool.source or "ai",
        )
        return [
            {
                "operation": "TASK_SCHEDULE_BLOCK_SYNCED",
                "widget_id": str(widget.id),
                "patch": {"block": await temporal_service.serialize_schedule_block(context.session, block)},
            }
        ]

    if not tool.block_id:
        raise SemanticValidationError("El bloque planificado objetivo no existe para esta operación.")

    existing_block = await temporal_service.get_schedule_block_or_raise(context.session, tool.block_id)
    _ensure_workspace_entity(existing_block, context.workspace_id, "El bloque planificado indicado")

    if tool.action == "update":
        if tool.task_id and tool.task_id != existing_block.task_id:
            await temporal_service.get_task_for_workspace(context.session, context.workspace_id, tool.task_id)
            existing_block.task_id = tool.task_id
            existing_block.updated_at = _utcnow()
            context.session.add(existing_block)
            await context.session.commit()
            await context.session.refresh(existing_block)

        block = await temporal_service.update_schedule_block(
            context.session,
            tool.block_id,
            starts_at=_parse_iso_datetime(tool.starts_at, user_timezone=context.user_timezone) if tool.starts_at is not None else None,
            ends_at=_parse_iso_datetime(tool.ends_at, user_timezone=context.user_timezone) if tool.ends_at is not None else None,
            all_day=tool.all_day,
            status=tool.status,
            source=tool.source,
        )
        return [
            {
                "operation": "TASK_SCHEDULE_BLOCK_SYNCED",
                "widget_id": str(widget.id),
                "patch": {"block": await temporal_service.serialize_schedule_block(context.session, block)},
            }
        ]

    await temporal_service.delete_schedule_block(context.session, tool.block_id)
    return [
        {
            "operation": "TASK_SCHEDULE_BLOCK_DELETED",
            "widget_id": str(widget.id),
            "patch": {"block_id": tool.block_id},
        }
    ]
