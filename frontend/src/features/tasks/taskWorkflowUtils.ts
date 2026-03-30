import type { TaskEntity, TaskWorkflow } from '../../types/widget';
import type { TaskWorkflowDefinition, TaskWorkflowSources } from '../workflows/workflowDefinition';

export const getWorkflowDefinitionForTask = (
  task: TaskEntity,
  sources?: TaskWorkflowSources,
): TaskWorkflowDefinition => (
  sources?.workflowDefinitionsById?.get(task.workflow_id)
  ?? {
    columns: task.workflow.columns,
    columnOrder: task.workflow.column_order,
    completionMode: task.workflow.completion_mode,
  }
);

export const getWorkflowColumnsForTask = (
  task: TaskEntity,
  sources?: TaskWorkflowSources,
): TaskWorkflow['columns'] =>
  getWorkflowDefinitionForTask(task, sources).columns;

export const getWorkflowStateForTask = (
  task: TaskEntity,
  sources?: TaskWorkflowSources,
) => {
  const definition = getWorkflowDefinitionForTask(task, sources);
  return definition.columns[task.current_state_id] ?? definition.columns[task.column_id] ?? null;
};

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

export const isTaskCompletedWithSources = (
  task: TaskEntity,
  sources?: TaskWorkflowSources,
): boolean =>
  isTaskCompletedForDefinition(task, getWorkflowDefinitionForTask(task, sources));

export const canToggleTaskCompletionForDefinition = (
  definition: TaskWorkflowDefinition,
): boolean => definition.completionMode === 'manual';

export const canToggleTaskCompletion = (task: TaskEntity): boolean =>
  canToggleTaskCompletionForDefinition(getWorkflowDefinitionForTask(task));

export const canToggleTaskCompletionWithSources = (
  task: TaskEntity,
  sources?: TaskWorkflowSources,
): boolean =>
  canToggleTaskCompletionForDefinition(getWorkflowDefinitionForTask(task, sources));
