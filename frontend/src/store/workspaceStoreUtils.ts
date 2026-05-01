import { createDefaultChecklistConfig } from '../features/ChecklistWidget/checklistUtils';
import { createDefaultClockConfig } from '../features/ClockWidget/clockUtils';
import { createDefaultKanbanConfig } from '../features/KanbanWidget/kanbanUtils';
import { createDefaultTaskFilters } from '../features/tasks/taskFilterUtils';
import { createDefaultTrackerConfig } from '../features/TrackerWidget/trackerUtils';
import type { CalendarWidgetConfig } from '../types/widget';
import { WIDGET_CATALOG } from '../lib/widgetCatalog';
import type { WorkspacePage } from '../types/page';
import type { Workspace } from '../types/workspace';
import type { WidgetInstance, WidgetLayout } from '../types/widget';

export const DEFAULT_WORKSPACE_VIEWPORT_CENTER = {
  x: 4000,
  y: 4000,
} as const;

export const getDefaultWidgetConfig = (type: string): WidgetInstance['config'] => {
  if (type === 'kanban') {
    return createDefaultKanbanConfig();
  }

  if (type === 'notes') {
    return {
      content: '',
      content_format: 'html',
    };
  }

  if (type === 'checklist') {
    return createDefaultChecklistConfig();
  }

  if (type === 'clock') {
    return createDefaultClockConfig();
  }

  if (type === 'task_list') {
    return {
      version: 5,
      filters: createDefaultTaskFilters(),
      sort: 'due_date_asc',
    };
  }

  if (type === 'tracker') {
    return createDefaultTrackerConfig();
  }

  if (type === 'calendar') {
    const defaultCalendarConfig: CalendarWidgetConfig = {
      version: 1,
      view: 'week',
      focusDate: null,
      timelineZoom: 1,
      visibleLayers: ['events', 'deadlines', 'planned', 'tracked', 'epics'],
      filters: {
        workflowIds: [],
        taskTypeIds: [],
        initiativeIds: [],
        includeCompletedTasks: false,
      },
      showWeekends: true,
    };
    return defaultCalendarConfig;
  }

  if (type === 'workflow_builder') {
    return {
      version: 1,
      selectedWorkflowId: null,
    };
  }

  if (type === 'epic_overview') {
    return {
      version: 1,
      showCompleted: true,
    };
  }

  return {};
};

export const getDefaultWidgetName = (type: string): string => {
  if (type === 'kanban') {
    return 'Nuevo Kanban';
  }

  if (type === 'checklist') {
    return 'Nueva Checklist';
  }

  if (type === 'clock') {
    return 'Nuevo Reloj';
  }

  if (type === 'task_list') {
    return 'Lista de Tareas';
  }

  if (type === 'tracker') {
    return 'Tracker';
  }

  if (type === 'calendar') {
    return 'Calendar';
  }

  if (type === 'workflow_builder') {
    return 'Workflow Builder';
  }

  if (type === 'epic_overview') {
    return 'Epics';
  }

  return 'Nueva Nota';
};

export const getDefaultWidgetLayout = (type: string): WidgetLayout => {
  const widgetDef = WIDGET_CATALOG.find((widget) => widget.type === type);
  const width = widgetDef?.defaultWidth ?? 550;
  const height = widgetDef?.defaultHeight ?? 600;
  return {
    x: DEFAULT_WORKSPACE_VIEWPORT_CENTER.x - width / 2,
    y: DEFAULT_WORKSPACE_VIEWPORT_CENTER.y - height / 2,
    w: width,
    h: height,
    zIndex: 100,
  };
};

export const createWorkspacePatch = (workspace: Workspace, patch: Partial<Workspace>): Workspace => ({
  ...workspace,
  ...patch,
});

export const getOrderedWorkspacePages = (workspace: Workspace | null | undefined): WorkspacePage[] => {
  if (!workspace) {
    return [];
  }

  return [...workspace.pages]
    .filter((page) => !page.archived_at)
    .sort((left, right) => {
      if (left.position !== right.position) {
        return left.position - right.position;
      }

      return left.title.localeCompare(right.title);
    });
};

export const getInitialWorkspacePage = (workspace: Workspace | null | undefined): WorkspacePage | null => (
  getOrderedWorkspacePages(workspace)[0] ?? null
);
