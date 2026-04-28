import { normalizeKanbanConfig } from '../KanbanWidget/kanbanUtils';
import { getResolvedBoardWorkflowId } from '../workflows/workflowDefinition';
import type { TaskEntity, WidgetInstance } from '../../types/widget';

export const findTaskNavigationWidget = (
  task: TaskEntity,
  widgets: WidgetInstance[],
): WidgetInstance | null => {
  const directBoardWidget = widgets.find((widget) => widget.id === task.board_widget_id && widget.type === 'kanban');
  if (directBoardWidget) {
    return directBoardWidget;
  }

  const workflowKanban = widgets.find((widget) => {
    if (widget.type !== 'kanban') {
      return false;
    }

    const boardConfig = normalizeKanbanConfig(widget.config);
    return getResolvedBoardWorkflowId(widget.id, boardConfig) === task.workflow_id;
  });
  if (workflowKanban) {
    return workflowKanban;
  }

  const visibleTaskList = widgets.find((widget) => widget.type === 'task_list' && !widget.layout?.minimized);
  if (visibleTaskList) {
    return visibleTaskList;
  }

  return widgets.find((widget) => widget.type === 'task_list') ?? null;
};

export const findEpicNavigationWidget = (widgets: WidgetInstance[]): WidgetInstance | null => {
  const visibleEpicWidget = widgets.find((widget) => widget.type === 'epic_overview' && !widget.layout?.minimized);
  if (visibleEpicWidget) {
    return visibleEpicWidget;
  }

  return widgets.find((widget) => widget.type === 'epic_overview') ?? null;
};

export const findCalendarNavigationWidget = (widgets: WidgetInstance[]): WidgetInstance | null => {
  const visibleCalendarWidget = widgets.find((widget) => widget.type === 'calendar' && !widget.layout?.minimized);
  if (visibleCalendarWidget) {
    return visibleCalendarWidget;
  }

  return widgets.find((widget) => widget.type === 'calendar') ?? null;
};
