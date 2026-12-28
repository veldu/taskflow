"""Plantillas incluidas. Usan el mismo blueprint y builder que Create With AI."""
from typing import Any, Dict, List

from app.schemas.workspace_creation import WorkspaceCreationBlueprint
from app.schemas.workspace_template import WorkspaceTemplate


def _column(title: str, kind: str) -> Dict[str, str]:
    return {"title": title, "kind": kind}


def _module(module_type: str, name: str, role: str, **payload: Any) -> Dict[str, Any]:
    return {"module_type": module_type, "name": name, "layout_role": role, "payload": payload}


def _template(id: str, name: str, description: str, modules: List[Dict[str, Any]]) -> WorkspaceTemplate:
    return WorkspaceTemplate(
        id=id,
        name=name,
        description=description,
        blueprint=WorkspaceCreationBlueprint(workspace_name=name, workspace_goal=description, modules=modules),
    )


TEMPLATES: List[WorkspaceTemplate] = [
    _template(
        "software-project",
        "Software Project",
        "Plan, build and ship a product with a delivery board and technical notes.",
        [
            _module(
                "kanban", "Delivery Board", "primary",
                columns=[
                    _column("Backlog", "pending"),
                    _column("In Progress", "active"),
                    _column("Review", "active"),
                    _column("Done", "done"),
                ],
                tasks=[
                    {"title": "Define the first release", "column_name": "Backlog"},
                    {"title": "Set up the repository", "column_name": "In Progress"},
                ],
            ),
            _module(
                "notes", "Technical Decisions", "secondary",
                sections=[
                    {"heading": "Context", "body_markdown": "What are we building, and for whom?"},
                    {"heading": "Decisions", "body_markdown": "- Decision, alternatives and reason"},
                ],
            ),
            _module(
                "checklist", "Release Checklist", "supporting",
                items=[{"label": label} for label in ("Tests pass", "Changelog updated", "Version tagged", "Release published")],
            ),
            _module("task_list", "Open Work", "reference", linked_module_name="Delivery Board", filters={"completion": "open"}),
        ],
    ),
    _template(
        "client-pipeline",
        "Client Pipeline",
        "Follow every client from first contact to delivery without losing track.",
        [
            _module(
                "kanban", "Clients", "primary",
                columns=[
                    _column("Lead", "pending"),
                    _column("Proposal", "active"),
                    _column("Active", "active"),
                    _column("Delivered", "done"),
                    _column("Lost", "cancelled"),
                ],
                tasks=[{"title": "Example client: send proposal", "column_name": "Proposal"}],
            ),
            _module(
                "notes", "Meeting Notes", "secondary",
                sections=[{"heading": "Next call", "body_markdown": "- Goal\n- Open questions\n- Agreed next step"}],
            ),
            _module("tracker", "Billable Time", "supporting", focus_note="Track time against the client you are working on."),
            _module("task_list", "Follow-ups", "supporting", linked_module_name="Clients", filters={"completion": "open"}),
        ],
    ),
    _template(
        "content-calendar",
        "Content Calendar",
        "Take ideas to published pieces with a pipeline and a publishing calendar.",
        [
            _module(
                "kanban", "Content Pipeline", "primary",
                columns=[
                    _column("Ideas", "pending"),
                    _column("Writing", "active"),
                    _column("Editing", "active"),
                    _column("Published", "done"),
                ],
                tasks=[{"title": "Write the first draft", "column_name": "Ideas"}],
            ),
            _module(
                "checklist", "Before Publishing", "secondary",
                items=[{"label": label} for label in ("Title reviewed", "Links checked", "Cover image ready")],
            ),
            _module("calendar", "Publishing Calendar", "supporting", initial_view="month"),
        ],
    ),
    _template(
        "study-plan",
        "Study Plan",
        "Organise subjects, deadlines and study sessions for a course or an exam.",
        [
            _module("calendar", "Study Calendar", "primary", initial_view="week"),
            _module("tracker", "Study Sessions", "secondary", focus_note="Start a session when you sit down to study."),
            _module(
                "kanban", "Topics", "supporting",
                columns=[_column("To Study", "pending"), _column("Studying", "active"), _column("Mastered", "done")],
                tasks=[{"title": "First topic", "column_name": "To Study"}],
            ),
            _module(
                "notes", "Summary", "supporting",
                sections=[{"heading": "Key ideas", "body_markdown": "- One idea per line, in your own words"}],
            ),
        ],
    ),
    _template(
        "personal-week",
        "Personal Week",
        "A simple space for this week: tasks, calendar and a place to think.",
        [
            _module("task_list", "This Week", "primary", filters={"completion": "open"}),
            _module("calendar", "Calendar", "primary", initial_view="week"),
            _module(
                "checklist", "Daily Habits", "supporting",
                items=[{"label": label} for label in ("Plan the day", "One important task", "Review tomorrow")],
            ),
            _module(
                "notes", "Weekly Review", "supporting",
                sections=[
                    {"heading": "What went well", "body_markdown": "-"},
                    {"heading": "What to change", "body_markdown": "-"},
                ],
            ),
        ],
    ),
]
