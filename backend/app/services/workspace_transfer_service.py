"""Exportar un workspace completo a JSON e importarlo como copia independiente."""
import re
import uuid
from typing import Any, Dict, List

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import SQLModel, select

from app.core.clock import utcnow
from app.db.models import (
    Event,
    Initiative,
    Task,
    TaskScheduleBlock,
    TaskTimeEntry,
    TaskType,
    Widget,
    Workflow,
    WorkflowState,
    WorkflowTransition,
    Workspace,
    WorkspaceTag,
)
from app.services import kanban_service, workspace_service
from app.services.html_sanitizer import sanitize_rich_text_html

EXPORT_FORMAT = "taskflow-workspace"
EXPORT_VERSION = 1

# El historial de chat no se exporta: puede contener datos privados.
_TABLES: Dict[str, type[SQLModel]] = {
    "tags": WorkspaceTag,
    "workflows": Workflow,
    "workflow_states": WorkflowState,
    "workflow_transitions": WorkflowTransition,
    "task_types": TaskType,
    "initiatives": Initiative,
    "widgets": Widget,
    "tasks": Task,
    "events": Event,
    "time_entries": TaskTimeEntry,
    "schedule_blocks": TaskScheduleBlock,
}
# Un estado antiguo puede tener un id corto como "done": solo es una referencia en estos campos.
_REFERENCE_FIELD_PATTERN = re.compile(r"id|.*(_id|Id|Ids)|columnOrder")
_UUID_PATTERN = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")


class WorkspaceImportError(ValueError):
    pass


async def export_workspace(session: AsyncSession, workspace_id: str) -> Dict[str, Any]:
    workspace = await workspace_service.get_workspace_or_raise(session, workspace_id)
    workflow_ids = select(Workflow.id).where(Workflow.workspace_id == workspace_id)

    tables: Dict[str, List[Dict[str, Any]]] = {}
    for name, model in _TABLES.items():
        belongs_to_workspace = (
            model.workspace_id == workspace_id
            if hasattr(model, "workspace_id")
            else model.workflow_id.in_(workflow_ids)
        )
        rows = (await session.execute(select(model).where(belongs_to_workspace))).scalars().all()
        tables[name] = [row.model_dump(mode="json") for row in rows if not getattr(row, "is_archived", False)]

    return {
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "exported_at": utcnow().isoformat(),
        "workspace": workspace.model_dump(mode="json"),
        "tables": tables,
    }


def _build_id_map(rows: List[Dict[str, Any]]) -> Dict[str, str]:
    id_map = {row["id"]: str(uuid.uuid4()) for row in rows if _UUID_PATTERN.fullmatch(row["id"])}
    for row in rows:
        if row["id"] not in id_map:
            # Ids derivados ("<workspace>::simple-tasks"): conservan su forma con el UUID nuevo.
            derived = _UUID_PATTERN.sub(lambda match: id_map.get(match[0], match[0]), row["id"])
            id_map[row["id"]] = derived if derived != row["id"] else str(uuid.uuid4())
    return id_map


def _replace_ids(value: Any, id_map: Dict[str, str], field: str = "") -> Any:
    """Sustituye ids también en claves, configs de widgets y referencias dentro del HTML."""
    if isinstance(value, dict):
        return {
            id_map.get(key, key) if field == "columns" else key: _replace_ids(item, id_map, key)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_replace_ids(item, id_map, field) for item in value]
    if isinstance(value, str):
        if value in id_map and _REFERENCE_FIELD_PATTERN.fullmatch(field):
            return id_map[value]
        return _UUID_PATTERN.sub(lambda match: id_map.get(match[0], match[0]), value)
    return value


def _check_references(instances: List[SQLModel]) -> None:
    """SQLite no aplica las claves foráneas: un fichero incompleto dejaría datos huérfanos."""
    known_ids = {instance.id for instance in instances}
    for instance in instances:
        for foreign_key in type(instance).__table__.foreign_keys:
            reference = getattr(instance, foreign_key.parent.key)
            if reference is not None and reference not in known_ids:
                raise WorkspaceImportError(f"Missing reference in {foreign_key.parent}")


async def import_workspace(session: AsyncSession, payload: Dict[str, Any]) -> Workspace:
    if payload.get("format") != EXPORT_FORMAT:
        raise WorkspaceImportError("This file is not a TaskFlow workspace.")
    if payload.get("version") != EXPORT_VERSION:
        raise WorkspaceImportError("This workspace was exported by a different version of TaskFlow.")

    try:
        tables = {name: payload["tables"].get(name, []) for name in _TABLES}
        id_map = _build_id_map([payload["workspace"], *(row for rows in tables.values() for row in rows)])
        workspace = Workspace.model_validate(_replace_ids(payload["workspace"], id_map))
        workspace.updated_at = utcnow()
        imported: List[SQLModel] = [workspace]

        for name, model in _TABLES.items():
            for row in _replace_ids(tables[name], id_map):
                instance = model.model_validate(row)
                if hasattr(instance, "workspace_id"):
                    instance.workspace_id = workspace.id
                if isinstance(instance, Widget) and instance.type == "kanban":
                    kanban_service.normalize_board_config(instance.config)
                if isinstance(instance, Widget) and "content" in instance.config:
                    instance.config = {
                        **instance.config,
                        "content": sanitize_rich_text_html(instance.config["content"]),
                    }
                if isinstance(instance, Task):
                    instance.description = sanitize_rich_text_html(instance.description)
                if isinstance(instance, TaskTimeEntry) and instance.ended_at is None:
                    continue  # Un temporizador en marcha no debe seguir contando en la copia.
                imported.append(instance)
        _check_references(imported)
    except (KeyError, TypeError, AttributeError, ValueError, kanban_service.KanbanDomainError) as exc:
        raise WorkspaceImportError("The workspace file is damaged or incomplete.") from exc

    session.add_all(imported)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise WorkspaceImportError("The workspace file is damaged or incomplete.") from exc
    return await workspace_service.get_workspace_or_raise(session, workspace.id, include_widgets=True)
