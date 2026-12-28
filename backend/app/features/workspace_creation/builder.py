import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import utcnow
from app.db.models import Task, Widget, Workspace
from app.features.orchestrator.support import render_markdown_to_html
from app.schemas.workspace_creation import (
    WorkspaceCreationBlueprint,
    WorkspaceCreationCalendarModule,
    WorkspaceCreationChecklistModule,
    WorkspaceCreationKanbanModule,
    WorkspaceCreationModule,
    WorkspaceCreationNotesModule,
    WorkspaceCreationTaskListModule,
    WorkspaceCreationTrackerModule,
)
from app.services import kanban_service, workflow_service, workspace_service


def _normalize_module_key(value: str) -> str:
    return value.strip().lower()


def _default_color_for_kind(kind: str) -> str:
    if kind == "active":
        return "#0ea5e9"
    if kind == "done":
        return "#22c55e"
    if kind == "cancelled":
        return "#ef4444"
    return "#64748b"


def _build_widget_dimensions(widget_type: str) -> Dict[str, int]:
    if widget_type == "kanban":
        return {"w": 1100, "h": 760}
    if widget_type == "notes":
        return {"w": 550, "h": 620}
    if widget_type == "checklist":
        return {"w": 440, "h": 580}
    if widget_type == "task_list":
        return {"w": 620, "h": 820}
    if widget_type == "tracker":
        return {"w": 360, "h": 380}
    if widget_type == "calendar":
        return {"w": 1180, "h": 820}
    return {"w": 550, "h": 600}


_LAYOUT_ORIGIN = {"x": 3580, "y": 3610}
_LAYOUT_ROW_WIDTH = 1760
_LAYOUT_GAP = 40
_LAYOUT_ROLE_ORDER = ("primary", "secondary", "supporting", "reference", "overview")


def _build_widget_layouts(modules: List[WorkspaceCreationModule]) -> List[Dict[str, int]]:
    """Coloca los widgets por filas según su rol, sin que se solapen."""

    def role_priority(index: int) -> int:
        role = modules[index].layout_role
        return _LAYOUT_ROLE_ORDER.index(role if role in _LAYOUT_ROLE_ORDER else "supporting")

    layouts: List[Dict[str, int]] = [{} for _ in modules]
    x = y = row_height = 0
    for order, index in enumerate(sorted(range(len(modules)), key=role_priority)):
        dimensions = _build_widget_dimensions(modules[index].module_type)
        if x and x + dimensions["w"] > _LAYOUT_ROW_WIDTH:
            x = 0
            y += row_height + _LAYOUT_GAP
            row_height = 0
        layouts[index] = {
            "x": _LAYOUT_ORIGIN["x"] + x,
            "y": _LAYOUT_ORIGIN["y"] + y,
            **dimensions,
            "zIndex": 100 + order,
        }
        x += dimensions["w"] + _LAYOUT_GAP
        row_height = max(row_height, dimensions["h"])
    return layouts


def _build_notes_content(
    module: WorkspaceCreationNotesModule,
    workspace_goal: str,
    include_guidance_notes: bool,
) -> str:
    sections = module.payload.sections
    if not sections:
        if not include_guidance_notes:
            return ""
        fallback_markdown = (
            f"# {module.name}\n\n"
            f"## Purpose\n\n{module.purpose or workspace_goal}\n\n"
            "## How To Use\n\n"
            "- Capture the key decisions for this workspace.\n"
            "- Update the system as the work evolves.\n"
            "- Keep this note as the reference point for the workflow.\n"
        )
        return render_markdown_to_html(fallback_markdown) or ""

    markdown_sections: List[str] = [f"# {module.name}"]
    for section in sections:
        markdown_sections.append(f"## {section.heading}")
        markdown_sections.append(section.body_markdown)

    return render_markdown_to_html("\n\n".join(markdown_sections)) or ""


async def _create_widget(
    session: AsyncSession,
    workspace_id: str,
    module: WorkspaceCreationModule,
    layout: Dict[str, int],
    workspace_goal: str,
    include_guidance_notes: bool,
) -> Widget:
    config = {}
    if isinstance(module, WorkspaceCreationKanbanModule):
        columns = module.payload.columns or []
        if not columns:
            columns = [
                type("Column", (), {"title": "To Do", "kind": "pending", "color": None})(),
                type("Column", (), {"title": "In Progress", "kind": "active", "color": None})(),
                type("Column", (), {"title": "Done", "kind": "done", "color": None})(),
            ]
        column_order = []
        column_map = {}
        for raw_column in columns:
            column_id = str(uuid.uuid4())
            column_order.append(column_id)
            column_map[column_id] = {
                "id": column_id,
                "title": raw_column.title,
                "color": raw_column.color or _default_color_for_kind(raw_column.kind),
                "kind": raw_column.kind,
            }
        workflow = await workflow_service.create_reusable_workflow_from_columns(
            session,
            workspace_id,
            name=module.name,
            columns=list(column_map.values()),
            transition_mode=module.payload.transition_mode,
        )
        completion_mode = "workflow_terminal" if any(
            column["kind"] == "done" for column in column_map.values()
        ) else "manual"
        config = {
            "version": 6,
            "workflowId": str(workflow.id),
            "completionMode": completion_mode,
            "taskTypeIds": [],
            "columnOrder": column_order,
            "columns": column_map,
            "tagCatalog": [],
        }
    elif isinstance(module, WorkspaceCreationNotesModule):
        config = {
            "content": _build_notes_content(module, workspace_goal, include_guidance_notes),
            "content_format": "html",
        }
    elif isinstance(module, WorkspaceCreationChecklistModule):
        config = {
            "version": 1,
            "items": [
                {
                    "id": str(uuid.uuid4()),
                    "label": item.label,
                    "completed": item.completed,
                }
                for item in module.payload.items
            ],
            "showTodayTasks": False,
        }
    elif isinstance(module, WorkspaceCreationTaskListModule):
        config = {
            "version": 5,
            "filters": module.payload.filters.model_dump(),
            "sort": module.payload.sort,
        }
    elif isinstance(module, WorkspaceCreationTrackerModule):
        config = {
            "version": 1,
            **(
                {"focusNote": module.payload.focus_note}
                if module.payload.focus_note
                else {}
            ),
        }
    elif isinstance(module, WorkspaceCreationCalendarModule):
        config = {
            "version": 1,
            "view": module.payload.initial_view,
            "focusDate": None,
            "timelineZoom": 1,
            "visibleLayers": list(module.payload.visible_layers),
            "filters": {
                "workflowIds": [],
                "taskTypeIds": [],
                "initiativeIds": [],
                "includeCompletedTasks": False,
            },
            "showWeekends": module.payload.show_weekends,
        }

    widget = Widget(
        workspace_id=workspace_id,
        type=module.module_type,
        name=module.name,
        config=config,
        layout=layout,
        updated_at=utcnow(),
    )
    session.add(widget)
    await session.flush()

    if widget.type == "kanban":
        await kanban_service.sync_board_workflow(session, widget, commit=False)
        await session.refresh(widget)

    return widget


async def _seed_kanban_tasks(
    session: AsyncSession,
    board: Widget,
    module: WorkspaceCreationKanbanModule,
    include_example_tasks: bool,
) -> None:
    if not include_example_tasks or not module.payload.tasks:
        return

    board_config = kanban_service.normalize_board_config(board.config)
    workflow_id = kanban_service.get_board_workflow_id(board)
    columns_by_title = {
        column["title"].strip().lower(): column_id
        for column_id, column in board_config["columns"].items()
        if isinstance(column, dict) and isinstance(column.get("title"), str)
    }
    first_column_id = board_config["columnOrder"][0]

    for index, task_seed in enumerate(module.payload.tasks):
        target_column_id = first_column_id
        if task_seed.column_name:
            target_column_id = columns_by_title.get(task_seed.column_name.strip().lower(), first_column_id)
        task = Task(
            workspace_id=board.workspace_id,
            workflow_id=workflow_id,
            current_state_id=target_column_id,
            title=task_seed.title.strip() or "New task",
            description=render_markdown_to_html(task_seed.description) or "",
            position=(index + 1) * 1000,
            created_at=utcnow(),
            updated_at=utcnow(),
            tags=[],
        )
        await kanban_service.sync_task_completed_field(
            session,
            task,
            completion_mode=kanban_service.get_completion_mode_from_config(board_config),
        )
        session.add(task)


def _resolve_task_list_workflow_id(
    module: WorkspaceCreationTaskListModule,
    created_modules_by_name: Dict[str, Widget],
    created_kanban_widgets: List[Widget],
) -> Optional[str]:
    if module.payload.linked_module_name:
        linked = created_modules_by_name.get(_normalize_module_key(module.payload.linked_module_name))
        if linked and linked.type == "kanban":
            return kanban_service.get_board_workflow_id(linked)

    if len(created_kanban_widgets) == 1:
        return kanban_service.get_board_workflow_id(created_kanban_widgets[0])

    return None


async def build_workspace_from_blueprint(
    session: AsyncSession,
    blueprint: WorkspaceCreationBlueprint,
    metadata: Optional[Dict[str, Any]] = None,
) -> Workspace:
    workspace = Workspace(
        name=blueprint.workspace_name,
        description=blueprint.workspace_goal,
        metadata_config={
            **({"created_with_ai": True} if metadata is None else metadata),
            "workspace_goal": blueprint.workspace_goal,
        },
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    session.add(workspace)
    await session.flush()

    await workflow_service.ensure_simple_tasks_workflow(session, workspace.id)

    created_modules_by_name: Dict[str, Widget] = {}
    created_kanban_widgets: List[Widget] = []
    task_list_pairs: List[tuple[WorkspaceCreationTaskListModule, Widget]] = []

    for module, layout in zip(blueprint.modules, _build_widget_layouts(blueprint.modules)):
        widget = await _create_widget(
            session,
            workspace.id,
            module,
            layout,
            blueprint.workspace_goal,
            blueprint.seed_policy.include_guidance_notes,
        )
        created_modules_by_name[_normalize_module_key(module.name)] = widget
        if widget.type == "kanban":
            created_kanban_widgets.append(widget)
        if isinstance(module, WorkspaceCreationTaskListModule):
            task_list_pairs.append((module, widget))
        if isinstance(module, WorkspaceCreationKanbanModule):
            await _seed_kanban_tasks(
                session,
                widget,
                module,
                blueprint.seed_policy.include_example_tasks,
            )

    for module, widget in task_list_pairs:
        workflow_id = _resolve_task_list_workflow_id(module, created_modules_by_name, created_kanban_widgets)
        if workflow_id:
            widget.config = {
                **widget.config,
                "filters": {
                    **widget.config.get("filters", {}),
                    "workflowIds": [workflow_id],
                },
            }
            session.add(widget)

    await session.flush()
    return await workspace_service.get_workspace_or_raise(session, workspace.id, include_widgets=True)
