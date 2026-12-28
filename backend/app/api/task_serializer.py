from collections.abc import Sequence
from typing import Any, Dict, List

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Task
from app.services import kanban_service


async def serialize_tasks(session: AsyncSession, tasks: Sequence[Task]) -> List[Dict[str, Any]]:
    """Forma pública de las tareas. Las consultas dependen de los workflows, no del número de tareas."""
    workspace_by_workflow = {task.workflow_id: task.workspace_id for task in tasks}
    transitions = await kanban_service.list_transitions_by_state(session, list(workspace_by_workflow))
    workflows = {
        workflow_id: await kanban_service.get_workflow_presentation(session, workspace_id, workflow_id)
        for workflow_id, workspace_id in workspace_by_workflow.items()
    }

    return [
        {
            "id": task.id,
            "workspace_id": task.workspace_id,
            "board_widget_id": task.board_widget_id,
            "column_id": task.column_id,
            "workflow_id": task.workflow_id,
            "current_state_id": task.current_state_id,
            "task_type_id": task.task_type_id,
            "initiative_id": task.initiative_id,
            "allowed_transition_state_ids": transitions.get((task.workflow_id, task.current_state_id), []),
            "title": task.title,
            "description": task.description,
            "completed": kanban_service.resolve_task_completed_value(task, workflows[task.workflow_id]),
            "completed_at": task.completed_at,
            "due_date": task.due_date,
            "tags": task.tags,
            "estimate_minutes": task.estimate_minutes,
            "tracked_minutes": task.tracked_minutes,
            "workflow": workflows[task.workflow_id],
            "position": task.position,
            "created_at": task.created_at,
            "updated_at": task.updated_at,
        }
        for task in tasks
    ]


async def serialize_task(session: AsyncSession, task: Task) -> Dict[str, Any]:
    [payload] = await serialize_tasks(session, [task])
    return payload
