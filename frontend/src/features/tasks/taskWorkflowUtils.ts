import type { KanbanColumn, KanbanTaskEntity, KanbanWidgetConfig, WidgetInstance } from '../../types/widget';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export interface TaskWorkflowDefinition {
  columns: Record<string, KanbanColumn>;
  columnOrder: string[];
  completionMode: NonNullable<KanbanWidgetConfig['completionMode']>;
}

export const getWorkflowDefinitionForTask = (
  task: KanbanTaskEntity,
  widgets: WidgetInstance[],
): TaskWorkflowDefinition => {
  const matchingBoard = widgets.find((widget) => {
    if (widget.type !== 'kanban') {
      return false;
    }

    const config = isRecord(widget.config) ? widget.config : {};
    const workflowId = typeof config.workflowId === 'string' && config.workflowId ? config.workflowId : widget.id;
    return workflowId === task.workflow_id;
  });

  if (!matchingBoard || !isRecord(matchingBoard.config) || !isRecord(matchingBoard.config.columns)) {
    return { columns: {}, columnOrder: [], completionMode: 'manual' };
  }

  const columns = Object.fromEntries(
    Object.entries(matchingBoard.config.columns)
      .filter((entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]))
      .map(([columnId, rawColumn]) => [
        columnId,
        {
          id: columnId,
          title: typeof rawColumn.title === 'string' ? rawColumn.title : 'Estado',
          color: typeof rawColumn.color === 'string' ? rawColumn.color : '#94a3b8',
          kind: rawColumn.kind === 'pending' || rawColumn.kind === 'active' || rawColumn.kind === 'done' || rawColumn.kind === 'cancelled'
            ? rawColumn.kind
            : 'pending',
        } satisfies KanbanColumn,
      ]),
  );

  const columnOrder = Array.isArray(matchingBoard.config.columnOrder)
    ? matchingBoard.config.columnOrder.filter((columnId): columnId is string => typeof columnId === 'string' && !!columns[columnId])
    : Object.keys(columns);

  return {
    columns,
    columnOrder,
    completionMode: matchingBoard.config.completionMode === 'workflow_terminal' ? 'workflow_terminal' : 'manual',
  };
};

export const getWorkflowColumnsForTask = (
  task: KanbanTaskEntity,
  widgets: WidgetInstance[],
): Record<string, KanbanColumn> => getWorkflowDefinitionForTask(task, widgets).columns;

export const isTaskCompletedForDefinition = (
  task: KanbanTaskEntity,
  definition: TaskWorkflowDefinition,
): boolean => {
  if (definition.completionMode === 'workflow_terminal') {
    const currentColumn = definition.columns[task.current_state_id] ?? definition.columns[task.column_id];
    return currentColumn?.kind === 'done';
  }

  return task.completed;
};

export const isTaskCompleted = (
  task: KanbanTaskEntity,
  widgets: WidgetInstance[],
): boolean => isTaskCompletedForDefinition(task, getWorkflowDefinitionForTask(task, widgets));

export const canToggleTaskCompletionForDefinition = (
  definition: TaskWorkflowDefinition,
): boolean => definition.completionMode === 'manual';

export const canToggleTaskCompletion = (
  task: KanbanTaskEntity,
  widgets: WidgetInstance[],
): boolean => canToggleTaskCompletionForDefinition(getWorkflowDefinitionForTask(task, widgets));
