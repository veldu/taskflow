import type { TaskEntity, TaskWorkflow } from '../../types/widget';

type TaskEntityLike = Partial<TaskEntity> & Pick<TaskEntity, 'id' | 'workspace_id' | 'workflow_id' | 'title' | 'description' | 'position' | 'created_at' | 'updated_at'>;

const buildFallbackWorkflow = (workflowId: string, stateId: string): TaskWorkflow => ({
  id: workflowId,
  column_order: stateId ? [stateId] : [],
  columns: stateId
    ? {
      [stateId]: {
        id: stateId,
        title: 'Current state',
        color: '#94a3b8',
        kind: 'pending',
      },
    }
    : {},
  completion_mode: 'manual',
});

export const normalizeTaskEntity = (task: TaskEntityLike): TaskEntity => {
  const currentStateId = task.current_state_id?.trim() || task.column_id?.trim() || '';
  const columnId = task.column_id?.trim() || currentStateId;
  const workflowId = task.workflow_id?.trim() || task.board_widget_id?.trim() || '';
  const boardWidgetId = task.board_widget_id?.trim() || workflowId;

  return {
    ...task,
    board_widget_id: boardWidgetId,
    column_id: columnId,
    current_state_id: currentStateId,
    workflow_id: workflowId,
    task_type_id: task.task_type_id ?? null,
    initiative_id: task.initiative_id ?? null,
    allowed_transition_state_ids: task.allowed_transition_state_ids ?? [],
    completed: task.completed ?? false,
    completed_at: task.completed_at ?? null,
    due_date: task.due_date ?? null,
    tags: task.tags ?? [],
    estimate_minutes: task.estimate_minutes ?? null,
    tracked_minutes: task.tracked_minutes ?? 0,
    workflow: task.workflow ?? buildFallbackWorkflow(workflowId, currentStateId),
  };
};
