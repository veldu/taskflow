import type { WidgetInstance, KanbanTaskEntity, KanbanWidgetConfig, TaskWorkflow } from '../../types/widget';
import type { WorkflowEntity } from '../../types/workflow';
import { normalizeKanbanConfig } from '../KanbanWidget/kanbanUtils';

export interface TaskWorkflowDefinition {
  columns: TaskWorkflow['columns'];
  columnOrder: string[];
  completionMode: TaskWorkflow['completion_mode'];
}

export interface TaskWorkflowSources {
  workflowDefinitionsById?: ReadonlyMap<string, TaskWorkflowDefinition>;
}

export const getResolvedBoardWorkflowId = (
  widgetId: string,
  boardConfig: KanbanWidgetConfig,
): string => boardConfig.workflowId?.trim() || widgetId;

export const buildTaskWorkflowDefinitionFromWorkflow = (
  workflow: WorkflowEntity,
): TaskWorkflowDefinition => ({
  columns: Object.fromEntries(
    workflow.states.map((state) => [state.id, {
      id: state.id,
      title: state.name,
      color: state.color,
      kind: state.category,
    }]),
  ),
  columnOrder: workflow.states
    .slice()
    .sort((left, right) => left.position - right.position)
    .map((state) => state.id),
  completionMode: workflow.states.some((state) => state.category === 'done') ? 'workflow_terminal' : 'manual',
});

export const buildTaskWorkflowDefinitionFromKanbanConfig = (
  boardConfig: KanbanWidgetConfig,
): TaskWorkflowDefinition => ({
  columns: boardConfig.columns,
  columnOrder: boardConfig.columnOrder,
  completionMode: boardConfig.completionMode ?? 'manual',
});

export const getBoardWorkflowDefinition = (
  _widgetId: string,
  boardConfig: KanbanWidgetConfig,
  linkedWorkflow: WorkflowEntity | null,
): TaskWorkflowDefinition => {
  if (boardConfig.workflowId && linkedWorkflow) {
    return buildTaskWorkflowDefinitionFromWorkflow(linkedWorkflow);
  }

  return buildTaskWorkflowDefinitionFromKanbanConfig({
    ...boardConfig,
    workflowId: boardConfig.workflowId ?? null,
  });
};

export const selectTasksForBoard = (
  tasks: KanbanTaskEntity[],
  boardWorkflowId: string,
  taskTypeIds: string[],
): KanbanTaskEntity[] => (
  taskTypeIds.length === 0
    ? tasks.filter((task) => task.workflow_id === boardWorkflowId)
    : tasks.filter((task) => task.workflow_id === boardWorkflowId && task.task_type_id !== null && taskTypeIds.includes(task.task_type_id))
);

export const createWorkflowDefinitionsById = (
  workflows: WorkflowEntity[],
  widgets: WidgetInstance[],
): Map<string, TaskWorkflowDefinition> => {
  const definitions = new Map<string, TaskWorkflowDefinition>();

  workflows.forEach((workflow) => {
    definitions.set(workflow.id, buildTaskWorkflowDefinitionFromWorkflow(workflow));
  });

  widgets.forEach((widget) => {
    if (widget.type !== 'kanban') {
      return;
    }

    const boardConfig = normalizeKanbanConfig(widget.config);
    if (boardConfig.workflowId) {
      return;
    }

    definitions.set(widget.id, buildTaskWorkflowDefinitionFromKanbanConfig(boardConfig));
  });

  return definitions;
};
