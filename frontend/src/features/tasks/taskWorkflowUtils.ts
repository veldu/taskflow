import type { TaskEntity, TaskWorkflow } from '../../types/widget';

export interface TaskWorkflowDefinition {
  columns: TaskWorkflow['columns'];
  columnOrder: string[];
  completionMode: TaskWorkflow['completion_mode'];
}

export const getWorkflowDefinitionForTask = (task: TaskEntity): TaskWorkflowDefinition => ({
  columns: task.workflow.columns,
  columnOrder: task.workflow.column_order,
  completionMode: task.workflow.completion_mode,
});

export const getWorkflowColumnsForTask = (task: TaskEntity): TaskWorkflow['columns'] =>
  getWorkflowDefinitionForTask(task).columns;

export const isTaskCompletedForDefinition = (
  task: TaskEntity,
  definition: TaskWorkflowDefinition,
): boolean => {
  if (definition.completionMode === 'workflow_terminal') {
    const currentColumn = definition.columns[task.current_state_id] ?? definition.columns[task.column_id];
    return currentColumn?.kind === 'done';
  }

  return task.completed;
};

export const isTaskCompleted = (task: TaskEntity): boolean =>
  isTaskCompletedForDefinition(task, getWorkflowDefinitionForTask(task));

export const canToggleTaskCompletionForDefinition = (
  definition: TaskWorkflowDefinition,
): boolean => definition.completionMode === 'manual';

export const canToggleTaskCompletion = (task: TaskEntity): boolean =>
  canToggleTaskCompletionForDefinition(getWorkflowDefinitionForTask(task));
