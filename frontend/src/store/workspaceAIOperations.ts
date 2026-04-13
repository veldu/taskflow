import type { AIOperationPatch, KanbanTaskEntity, WidgetInstance } from '../types/widget';
import {
  appendWidgetToWorkspace,
  removeWidgetFromWorkspaces,
  updateWidgetInWorkspaces,
} from './workspaceDomainHelpers';
import { useCalendarStore } from './useCalendarStore';
import { useTaskStore } from './useTaskStore';
import { useWorkspaceStore } from './useWorkspaceStore';
import { useWorkspaceUIStore } from './useWorkspaceUIStore';
import {
  getDefaultWidgetConfig,
  getDefaultWidgetLayout,
  getDefaultWidgetName,
} from './workspaceStoreUtils';

const asConfigRecord = (config: WidgetInstance['config']): Record<string, unknown> =>
  config && typeof config === 'object' ? { ...config } : {};

const asWidgetLayout = (
  layout: AIOperationPatch['layout'] | undefined,
  widgetType: string,
) => ({
  ...getDefaultWidgetLayout(widgetType),
  ...(layout ?? {}),
});

const updateWidgetInDomainStore = (
  widgetId: string,
  updater: (widget: WidgetInstance) => WidgetInstance,
) => {
  useWorkspaceStore.setState((state) => ({
    workspaces: updateWidgetInWorkspaces(state.workspaces, widgetId, updater),
  }));
};

export const applyAIOperation = (operation: string, widgetId: string, patch: AIOperationPatch) => {
  const activeId = useWorkspaceStore.getState().activeWorkspaceId;
  if (!activeId) return;

  if (operation === 'CREATE') {
    const newWidget: WidgetInstance = {
      id: widgetId,
      type: patch.type || 'notes',
      name: patch.title || getDefaultWidgetName(patch.type || 'notes'),
      config: patch.config || getDefaultWidgetConfig(patch.type || 'notes'),
      layout: asWidgetLayout(patch.layout, patch.type || 'notes'),
    };

    useWorkspaceStore.setState((state) => ({
      workspaces: appendWidgetToWorkspace(state.workspaces, activeId, newWidget),
    }));
    return;
  }

  if (operation === 'UPDATE') {
    updateWidgetInDomainStore(widgetId, (widget) => {
      if (patch.config !== undefined) {
        return {
          ...widget,
          name: patch.title ?? widget.name,
          config: patch.config,
        };
      }

      const newConfig = asConfigRecord(widget.config);
      if (patch.content !== undefined) {
        newConfig.content = patch.content;
        if (widget.type === 'notes' && newConfig.content_format === undefined) {
          newConfig.content_format = 'html';
        }
      }

      return {
        ...widget,
        name: patch.title ?? widget.name,
        config: newConfig,
      };
    });
    return;
  }

  if (
    operation === 'KANBAN_TASK_CREATED'
    || operation === 'KANBAN_TASK_UPDATED'
    || operation === 'KANBAN_TASK_MOVED'
  ) {
    const task = patch.task as KanbanTaskEntity | undefined;
    if (!task) {
      return;
    }
    useTaskStore.getState().upsertTaskInWorkspace(task.workspace_id, task);
    return;
  }

  if (operation === 'KANBAN_TASK_DELETED') {
    const taskId = patch.task_id as string | undefined;
    if (!taskId) {
      return;
    }
    useTaskStore.getState().removeTaskFromWorkspace(activeId, taskId);
    return;
  }

  if (
    operation === 'CALENDAR_EVENT_CREATED'
    || operation === 'CALENDAR_EVENT_UPDATED'
    || operation === 'CALENDAR_EVENT_DELETED'
  ) {
    useCalendarStore.getState().invalidateWorkspaceCalendar(activeId);
    return;
  }

  if (operation === 'TIME_ENTRY_SYNCED') {
    useCalendarStore.getState().invalidateWorkspaceCalendar(activeId);
    useCalendarStore.setState((state) => ({
      activeTimeEntryByWorkspace: {
        ...state.activeTimeEntryByWorkspace,
        [activeId]: patch.active_time_entry ?? null,
      },
    }));
    void useTaskStore.getState().loadWorkspaceTasks(activeId, true);
    return;
  }

  if (operation === 'DELETE' || operation === 'ARCHIVE') {
    useWorkspaceStore.setState((state) => ({
      workspaces: removeWidgetFromWorkspaces(state.workspaces, widgetId),
    }));
    if (useWorkspaceUIStore.getState().focusedWidgetId === widgetId) {
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
    }
    return;
  }

  if (operation === 'BULK_DELETE' || operation === 'BULK_ARCHIVE') {
    const targetType = patch.target_type || patch.type || 'all';
    if (targetType === 'kanban' || targetType === 'all') {
      useTaskStore.getState().clearTaskCache();
    }
    useWorkspaceStore.setState((state) => {
      const focusedWidget = state.workspaces
        .flatMap((workspace) => workspace.widgets)
        .find((widget) => widget.id === useWorkspaceUIStore.getState().focusedWidgetId);
      const willDeleteFocused = focusedWidget && (targetType === 'all' || focusedWidget.type === targetType);

      if (willDeleteFocused) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      }

      return {
        workspaces: state.workspaces.map((workspace) => ({
          ...workspace,
          widgets: workspace.widgets.filter((widget) => (targetType === 'all' ? false : widget.type !== targetType)),
        })),
      };
    });
    return;
  }

  if (operation === 'BULK_UPDATE') {
    const targetType = patch.target_type;
    useWorkspaceStore.setState((state) => ({
      workspaces: state.workspaces.map((workspace) => ({
        ...workspace,
        widgets: workspace.widgets.map((widget) => {
          if (targetType !== 'all' && widget.type !== targetType) return widget;
          return {
            ...widget,
            name: patch.title ?? widget.name,
            config: {
              ...widget.config,
              ...(patch.content !== undefined ? { content: patch.content } : {}),
            },
          };
        }),
      })),
    }));
    return;
  }

  if (operation === 'RESTORE') {
    const restoredWidget: WidgetInstance = {
      id: widgetId,
      type: patch.type || 'notes',
      name: patch.title || getDefaultWidgetName(patch.type || 'notes'),
      config: patch.config || getDefaultWidgetConfig(patch.type || 'notes'),
      layout: asWidgetLayout(patch.layout, patch.type || 'notes'),
    };

    useWorkspaceStore.setState((state) => ({
      workspaces: appendWidgetToWorkspace(state.workspaces, activeId, restoredWidget),
    }));
    return;
  }

  if (operation === 'BULK_RESTORE') {
    void useWorkspaceStore.getState().loadWorkspaces();
  }
};
