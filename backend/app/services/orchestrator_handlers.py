from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Widget
from app.schemas.tools import (
    ManageKanbanColumnTool,
    ManageKanbanTaskTool,
    ManageWidgetTool,
    RenameWidgetTool,
    UpdateNoteContentTool,
)
from app.services import kanban_service
from app.services.orchestrator_errors import SemanticValidationError
from app.services.orchestrator_support import (
    build_kanban_tags,
    build_widget_config,
    build_widget_layout,
    generate_kanban_column_id,
    get_default_widget_name,
)
from app.services.widget_lifecycle import archive_widget as archive_widget_record


@dataclass
class OrchestratorExecutionContext:
    session: AsyncSession
    workspace_id: str
    viewport_center: Optional[Dict[str, float]]
    get_widgets: Callable[[AsyncSession, str, bool], Awaitable[List[Widget]]]
    resolve_target: Callable[[Optional[str], Optional[str], List[Widget]], Widget]
    get_widget_by_id: Callable[[AsyncSession, str, str, Optional[str]], Awaitable[Widget]]


def serialize_kanban_task(task: Any) -> Dict[str, Any]:
    if hasattr(task, "model_dump"):
        return task.model_dump()

    return {
        "id": task.id,
        "workspace_id": task.workspace_id,
        "board_widget_id": task.board_widget_id,
        "column_id": task.column_id,
        "current_state_id": task.current_state_id,
        "workflow_id": task.workflow_id,
        "allowed_transition_state_ids": getattr(task, "allowed_transition_state_ids", []),
        "title": task.title,
        "description": task.description,
        "due_date": task.due_date.isoformat() if task.due_date else None,
        "tags": task.tags,
        "position": task.position,
        "created_at": task.created_at.isoformat(),
        "updated_at": task.updated_at.isoformat(),
    }


async def execute_tool(tool: Any, context: OrchestratorExecutionContext) -> List[Dict[str, Any]]:
    if isinstance(tool, ManageWidgetTool):
        return await handle_manage_widget(tool, context)
    if isinstance(tool, RenameWidgetTool):
        return await handle_rename_widget(tool, context)
    if isinstance(tool, UpdateNoteContentTool):
        return await handle_note_update(tool, context)
    if isinstance(tool, ManageKanbanColumnTool):
        return await handle_kanban_column(tool, context)
    if isinstance(tool, ManageKanbanTaskTool):
        return await handle_kanban_task(tool, context)
    return []


async def handle_manage_widget(
    tool: ManageWidgetTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    session = context.session

    if tool.action == "create":
        layout = build_widget_layout(tool.widget_type, context.viewport_center)
        widget_config = build_widget_config(tool.widget_type, tool.initial_content)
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

    if tool.action == "archive":
        widgets = await context.get_widgets(session, context.workspace_id, False)
        if tool.apply_to_all:
            for widget in widgets:
                if widget.type == tool.widget_type:
                    await archive_widget_record(widget, session)
            return [
                {
                    "operation": "BULK_ARCHIVE",
                    "widget_id": "",
                    "patch": {"type": tool.widget_type},
                }
            ]

        widget = context.resolve_target(getattr(tool, "widget_id", None), tool.widget_name, widgets)
        widget = await archive_widget_record(widget, session)
        return [{"operation": "ARCHIVE", "widget_id": str(widget.id), "patch": {}}]

    archived = await context.get_widgets(session, context.workspace_id, True)
    if tool.apply_to_all:
        for widget in archived:
            if widget.type == tool.widget_type:
                widget.is_archived = False
                session.add(widget)
        await session.commit()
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
    session.add(widget)
    await session.commit()
    await session.refresh(widget)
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


async def handle_kanban_column(
    tool: ManageKanbanColumnTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session, context.workspace_id, tool.widget_id, "kanban"
    )
    kanban_config = kanban_service.normalize_board_config(widget.config)
    columns = kanban_config["columns"]
    column_order = kanban_config["columnOrder"]

    if tool.action == "create":
        if not tool.title or not tool.title.strip():
            raise SemanticValidationError("Para crear una columna kanban se requiere un título.")
        column_id = generate_kanban_column_id()
        columns[column_id] = {
            "id": column_id,
            "title": tool.title.strip(),
            "color": "#94a3b8",
            "kind": "pending",
        }
        column_order.append(column_id)
    elif tool.action == "rename":
        if not tool.column_id or tool.column_id not in columns:
            raise SemanticValidationError("La columna kanban objetivo no existe para renombrar.")
        if not tool.title or not tool.title.strip():
            raise SemanticValidationError("Para renombrar una columna kanban se requiere un título.")
        columns[tool.column_id]["title"] = tool.title.strip()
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

    widget.config = kanban_config
    context.session.add(widget)
    await kanban_service.sync_board_workflow(context.session, widget)
    await context.session.commit()
    await context.session.refresh(widget)

    return [
        {
            "operation": "UPDATE",
            "widget_id": str(widget.id),
            "patch": {"config": widget.config},
        }
    ]


async def handle_kanban_task(
    tool: ManageKanbanTaskTool,
    context: OrchestratorExecutionContext,
) -> List[Dict[str, Any]]:
    widget = await context.get_widget_by_id(
        context.session, context.workspace_id, tool.widget_id, "kanban"
    )
    kanban_config = kanban_service.normalize_board_config(widget.config)
    tags = build_kanban_tags(tool.tags)

    if tool.action == "create":
        target_column_id = tool.target_column_id or (
            kanban_config["columnOrder"][0] if kanban_config["columnOrder"] else None
        )
        if not target_column_id or target_column_id not in kanban_config["columns"]:
            raise SemanticValidationError("No se pudo resolver la columna destino para crear la tarea.")
        task = await kanban_service.create_task(
            session=context.session,
            board_widget_id=str(widget.id),
            column_id=target_column_id,
            title=tool.title or "Nueva tarea",
            description=tool.description or "",
            tags=tags,
        )
        return [
            {
                "operation": "KANBAN_TASK_CREATED",
                "widget_id": str(widget.id),
                "patch": {"task": serialize_kanban_task(task)},
            }
        ]

    if tool.action == "edit":
        if not tool.task_id:
            raise SemanticValidationError("La tarea kanban objetivo no existe para editar.")
        task = await kanban_service.update_task(
            session=context.session,
            task_id=tool.task_id,
            title=tool.title,
            description=tool.description,
            tags=tags,
        )
        return [
            {
                "operation": "KANBAN_TASK_UPDATED",
                "widget_id": str(widget.id),
                "patch": {"task": serialize_kanban_task(task)},
            }
        ]

    if tool.action == "move":
        if not tool.task_id:
            raise SemanticValidationError("La tarea kanban objetivo no existe para mover.")
        if not tool.target_column_id or tool.target_column_id not in kanban_config["columns"]:
            raise SemanticValidationError("La columna destino de la tarea kanban no existe.")
        task = await kanban_service.move_task(
            session=context.session,
            task_id=tool.task_id,
            target_column_id=tool.target_column_id,
            target_index=10_000,
        )
        return [
            {
                "operation": "KANBAN_TASK_MOVED",
                "widget_id": str(widget.id),
                "patch": {"task": serialize_kanban_task(task)},
            }
        ]

    if not tool.task_id:
        raise SemanticValidationError("La tarea kanban objetivo no existe para borrar.")
    await kanban_service.delete_task(context.session, tool.task_id)
    return [
        {
            "operation": "KANBAN_TASK_DELETED",
            "widget_id": str(widget.id),
            "patch": {"task_id": tool.task_id},
        }
    ]
