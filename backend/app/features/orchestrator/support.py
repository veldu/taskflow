import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

import markdown

from app.schemas.tools import validate_tool_calls

DEFAULT_WORKSPACE_VIEWPORT_CENTER = {"x": 4000, "y": 4000}
DEFAULT_USER_TIMEZONE = "UTC"


def normalize_user_timezone(value: Optional[str]) -> str:
    if not value:
        return DEFAULT_USER_TIMEZONE

    candidate = value.strip()
    if not candidate:
        return DEFAULT_USER_TIMEZONE

    try:
        ZoneInfo(candidate)
    except Exception:
        return DEFAULT_USER_TIMEZONE

    return candidate


def build_temporal_context(
    timezone_name: Optional[str],
    now_utc: Optional[datetime] = None,
) -> Dict[str, str]:
    resolved_timezone = normalize_user_timezone(timezone_name)
    zone = ZoneInfo(resolved_timezone)

    current_utc = now_utc or datetime.now(timezone.utc)
    if current_utc.tzinfo is None:
        current_utc = current_utc.replace(tzinfo=timezone.utc)
    else:
        current_utc = current_utc.astimezone(timezone.utc)

    local_now = current_utc.astimezone(zone)

    return {
        "timezone": resolved_timezone,
        "local_date": local_now.date().isoformat(),
        "local_time": local_now.strftime("%H:%M"),
        "local_weekday": local_now.strftime("%A"),
        "local_datetime_iso": local_now.isoformat(),
        "utc_datetime_iso": current_utc.isoformat().replace("+00:00", "Z"),
    }


def build_widget_layout(
    widget_type: str,
    viewport_center: Optional[Dict[str, float]] = None,
) -> Dict[str, float]:
    default_dimensions = {
        "notes": {"w": 550, "h": 620},
        "kanban": {"w": 1205, "h": 760},
        "checklist": {"w": 440, "h": 580},
        "clock": {"w": 360, "h": 360},
        "task_list": {"w": 620, "h": 820},
        "tracker": {"w": 350, "h": 350},
        "calendar": {"w": 1180, "h": 820},
        "workflow_builder": {"w": 1280, "h": 920},
    }
    dimensions = default_dimensions.get(widget_type, {"w": 550, "h": 600})
    center = viewport_center or DEFAULT_WORKSPACE_VIEWPORT_CENTER
    x = center["x"] - dimensions["w"] / 2
    y = center["y"] - dimensions["h"] / 2

    return {
        "x": x,
        "y": y,
        "w": dimensions["w"],
        "h": dimensions["h"],
        "zIndex": 100,
    }


def extract_json(text_response: str) -> str:
    text = text_response.strip()
    start = text.find("[")
    end = text.rfind("]")
    if start != -1 and end != -1:
        return text[start : end + 1]
    return text


def parse_tool_call_list(text_response: str, tool_context: str = "global") -> List[Any]:
    try:
        clean_text = extract_json(text_response)
        return validate_tool_calls(clean_text, tool_context)
    except Exception as exc:
        raise ValueError(
            f"Invalid JSON array format or Schema validation failed: {exc}\nRaw Response: {text_response}"
        ) from exc


def render_markdown_to_html(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if not value:
        return ""
    return markdown.markdown(value, extensions=["fenced_code", "tables"])


def get_default_widget_name(widget_type: str) -> str:
    if widget_type == "kanban":
        return "Nuevo Kanban"
    if widget_type == "checklist":
        return "Nueva Checklist"
    if widget_type == "clock":
        return "Nuevo Reloj"
    if widget_type == "task_list":
        return "Lista de Tareas"
    if widget_type == "tracker":
        return "Tracker"
    if widget_type == "calendar":
        return "Calendar"
    if widget_type == "workflow_builder":
        return "Workflow Builder"
    return "Nueva Nota"


def _normalize_kanban_column_titles(initial_columns: Optional[List[str]]) -> List[str]:
    if not isinstance(initial_columns, list):
        return []

    normalized: List[str] = []
    seen = set()
    for raw_title in initial_columns:
        if not isinstance(raw_title, str):
            continue
        title = raw_title.strip()
        if not title:
            continue
        lowered = title.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        normalized.append(title)
    return normalized


def _infer_kanban_column_kind(title: str) -> str:
    normalized_title = title.strip().lower()
    if not normalized_title:
        return "pending"

    if any(token in normalized_title for token in ("cancel", "abandon", "archive", "drop")):
        return "cancelled"

    if any(
        token in normalized_title
        for token in (
            "done",
            "complete",
            "completed",
            "hecho",
            "terminado",
            "finalizado",
            "closed",
            "resolved",
            "published",
            "shipped",
            "delivered",
        )
    ):
        return "done"

    if any(
        token in normalized_title
        for token in (
            "in progress",
            "progress",
            "doing",
            "active",
            "working",
            "review",
            "qa",
            "testing",
            "blocked",
            "draft",
            "refin",
            "build",
            "deploy",
        )
    ):
        return "active"

    return "pending"


def _kanban_color_for_kind(kind: str) -> str:
    if kind == "active":
        return "#0ea5e9"
    if kind == "done":
        return "#22c55e"
    if kind == "cancelled":
        return "#ef4444"
    return "#64748b"


def create_default_kanban_config(initial_columns: Optional[List[str]] = None) -> Dict[str, Any]:
    normalized_titles = _normalize_kanban_column_titles(initial_columns)
    if not normalized_titles:
        normalized_titles = ["To Do", "In Progress"]

    column_order: List[str] = []
    columns: Dict[str, Dict[str, str]] = {}
    for title in normalized_titles:
        column_id = generate_kanban_column_id()
        kind = _infer_kanban_column_kind(title)
        column_order.append(column_id)
        columns[column_id] = {
            "id": column_id,
            "title": title,
            "color": _kanban_color_for_kind(kind),
            "kind": kind,
        }

    return {
        "version": 2,
        "columnOrder": column_order,
        "columns": columns,
        "tagCatalog": [],
    }


def create_default_checklist_config() -> Dict[str, Any]:
    return {
        "version": 1,
        "items": [
            {"id": str(uuid.uuid4()), "label": "Define the goal", "completed": False},
            {"id": str(uuid.uuid4()), "label": "Break it into actionable steps", "completed": False},
            {"id": str(uuid.uuid4()), "label": "Mark progress as you go", "completed": True},
        ],
        "showTodayTasks": False,
    }


def create_default_clock_config() -> Dict[str, Any]:
    return {
        "version": 1,
        "mode": "current_time",
        "countdownDurationMs": 300000,
        "countdownTargetAt": None,
        "countdownRunning": False,
        "stopwatchElapsedMs": 0,
        "stopwatchStartedAt": None,
        "stopwatchRunning": False,
        "pomodoroFocusMinutes": 25,
        "pomodoroBreakMinutes": 5,
        "pomodoroPhase": "focus",
        "pomodoroTargetAt": None,
        "pomodoroRunning": False,
        "pomodoroCompletedCycles": 0,
    }


def build_widget_config(
    widget_type: str,
    initial_content: Optional[str] = None,
    initial_columns: Optional[List[str]] = None,
) -> Dict[str, Any]:
    if widget_type == "notes":
        return {"content": initial_content or "", "content_format": "html"}
    if widget_type == "checklist":
        return create_default_checklist_config()
    if widget_type == "clock":
        return create_default_clock_config()
    if widget_type == "task_list":
        return {
            "version": 5,
            "filters": {
                "workflowIds": [],
                "taskTypeIds": [],
                "initiativeIds": [],
                "stateTypes": [],
                "stateId": None,
                "tagIds": [],
                "completion": "all",
                "date": "all",
            },
            "sort": "due_date_asc",
        }
    if widget_type == "tracker":
        return {"version": 1}
    if widget_type == "calendar":
        return {
            "version": 1,
            "view": "week",
            "focusDate": None,
            "timelineZoom": 1,
            "visibleLayers": ["events", "deadlines", "planned", "tracked", "epics"],
            "filters": {
                "workflowIds": [],
                "taskTypeIds": [],
                "initiativeIds": [],
                "includeCompletedTasks": False,
            },
            "showWeekends": True,
        }
    if widget_type == "workflow_builder":
        return {"version": 1, "selectedWorkflowId": None}
    return create_default_kanban_config(initial_columns)


def generate_kanban_column_id() -> str:
    return str(uuid.uuid4())


def build_kanban_tags(labels: Optional[List[str]]) -> Optional[List[Dict[str, str]]]:
    if labels is None:
        return None

    palette = ["#ef4444", "#0ea5e9", "#8b5cf6", "#10b981", "#f59e0b", "#ec4899"]
    normalized: List[Dict[str, str]] = []
    seen = set()
    for index, label in enumerate(labels):
        if not isinstance(label, str):
            continue
        clean_label = label.strip()
        if not clean_label:
            continue
        lowered = clean_label.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        normalized.append(
            {
                "id": str(uuid.uuid4()),
                "label": clean_label,
                "color": palette[index % len(palette)],
            }
        )
    return normalized


def normalize_legacy_kanban_config(raw_config: Any) -> Dict[str, Any]:
    if not isinstance(raw_config, dict):
        raw_config = {}

    tasks: Dict[str, Dict[str, Any]] = {}
    raw_tasks = raw_config.get("tasks")
    if isinstance(raw_tasks, dict):
        for task_id, task in raw_tasks.items():
            if not isinstance(task_id, str) or not isinstance(task, dict):
                continue
            tasks[task_id] = {
                "id": task_id,
                "content": task.get("content") if isinstance(task.get("content"), str) else "",
                "createdAt": (
                    task.get("createdAt")
                    if isinstance(task.get("createdAt"), str)
                    else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
                ),
            }

    columns: Dict[str, Dict[str, Any]] = {}
    raw_columns = raw_config.get("columns")
    if isinstance(raw_columns, dict):
        for column_id, column in raw_columns.items():
            if not isinstance(column_id, str) or not isinstance(column, dict):
                continue
            raw_task_ids = column.get("taskIds") if isinstance(column.get("taskIds"), list) else []
            columns[column_id] = {
                "id": column_id,
                "title": (
                    column.get("title")
                    if isinstance(column.get("title"), str) and column.get("title").strip()
                    else "Nueva columna"
                ),
                "taskIds": [
                    task_id for task_id in raw_task_ids if isinstance(task_id, str) and task_id in tasks
                ],
            }

    raw_order = raw_config.get("columnOrder") if isinstance(raw_config.get("columnOrder"), list) else []
    column_order = [column_id for column_id in raw_order if isinstance(column_id, str) and column_id in columns]
    for column_id in columns.keys():
        if column_id not in column_order:
            column_order.append(column_id)

    if not column_order:
        first_column_id = str(uuid.uuid4())
        second_column_id = str(uuid.uuid4())
        columns = {
            first_column_id: {"id": first_column_id, "title": "Por hacer", "taskIds": []},
            second_column_id: {"id": second_column_id, "title": "En progreso", "taskIds": []},
        }
        column_order = [first_column_id, second_column_id]

    return {
        "version": 1,
        "columnOrder": column_order,
        "columns": columns,
        "tasks": tasks,
    }
