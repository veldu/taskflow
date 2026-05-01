import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import { WIDGET_CATALOG } from '../lib/widgetCatalog';
import type { WidgetInstance, WidgetLayout } from '../types/widget';
import {
  appendWidgetToWorkspace,
  removeWidgetFromWorkspaces,
  updateWidgetInWorkspaces,
} from './workspaceDomainHelpers';
import { useWorkspaceStore } from './useWorkspaceStore';
import { useWorkspaceUIStore } from './useWorkspaceUIStore';
import {
  DEFAULT_WORKSPACE_VIEWPORT_CENTER,
  getDefaultWidgetConfig,
} from './workspaceStoreUtils';
import {
  flushPendingWidgetSaves,
  updateWidgetConfigWithPersistence,
} from './workspaceWidgetPersistence';
import type { Workspace } from '../types/workspace';
import { useWorkflowStore } from './useWorkflowStore';
import { useTaskStore } from './useTaskStore';

type WidgetStore = {
  addWidget: (type: string, center?: { x: number; y: number }) => Promise<WidgetInstance | null>;
  archiveWidget: (widgetId: string) => Promise<void>;
  bringWidgetToFront: (widgetId: string) => Promise<void>;
  minimizeWidget: (widgetId: string) => Promise<void>;
  moveWidget: (widgetId: string, layout: WidgetLayout) => Promise<void>;
  restoreMinimizedWidget: (widgetId: string) => Promise<void>;
  updateWidgetConfig: (widgetId: string, configPatch: object) => void;
  renameWidget: (widgetId: string, name: string) => Promise<void>;
  restoreWidget: (widgetId: string) => Promise<void>;
  flushPendingWidgetSaves: () => Promise<void>;
};

type WidgetZIndexAssignment = {
  widgetId: string;
  zIndex: number;
};

const DEFAULT_WIDGET_LAYOUT: WidgetLayout = {
  x: 0,
  y: 0,
  w: 400,
  h: 500,
};

const Z_INDEX_NORMALIZATION_DEBOUNCE_MS = 1200;
const Z_INDEX_NORMALIZATION_BASE_THRESHOLD = 48;
const pendingPageZIndexNormalizations = new Map<string, ReturnType<typeof setTimeout>>();

const updateWidgetInDomainStore = (
  widgetId: string,
  updater: (widget: WidgetInstance) => WidgetInstance,
) => {
  useWorkspaceStore.setState((state) => ({
    workspaces: updateWidgetInWorkspaces(state.workspaces, widgetId, updater),
  }));
};

const reportWorkspaceError = (message: string) => {
  useWorkspaceStore.setState({ error: message });
};

const syncKanbanWorkflowInStore = async (workspaceId: string | null | undefined) => {
  if (!workspaceId) {
    return;
  }

  await Promise.all([
    useWorkflowStore.getState().loadWorkspaceWorkflows(workspaceId, true),
    useTaskStore.getState().loadWorkspaceTasks(workspaceId, true),
  ]);
};

const patchWidgetLayoutOptimistically = async (
  widgetId: string,
  layoutPatch: Partial<WidgetLayout>,
  errorMessage: string,
) => {
  const previousWorkspaces = useWorkspaceStore.getState().workspaces;

  updateWidgetInDomainStore(widgetId, (widget) => {
    return {
      ...widget,
      layout: {
        ...(widget.layout ?? DEFAULT_WIDGET_LAYOUT),
        ...layoutPatch,
      },
    };
  });

  try {
    await apiRequest(`/widgets/${widgetId}/layout`, {
      method: 'PATCH',
      body: { layout: layoutPatch },
    });
  } catch (error) {
    console.error(errorMessage, error);
    useWorkspaceStore.setState({ workspaces: previousWorkspaces });
    reportWorkspaceError(errorMessage);
    throw error;
  }
};

const getWidgetById = (widgetId: string): WidgetInstance | null =>
  useWorkspaceStore.getState().workspaces
    .flatMap((workspace) => workspace.widgets)
    .find((widget) => widget.id === widgetId) ?? null;

const getWorkspaceWidgets = (workspaceId: string, pageId?: string | null): WidgetInstance[] => {
  const widgets = useWorkspaceStore.getState().workspaces.find((workspace) => workspace.id === workspaceId)?.widgets ?? [];
  if (!pageId) {
    return widgets;
  }

  return widgets.filter((widget) => widget.page_id === pageId);
};

const getTopZIndex = (widgets: WidgetInstance[]): number =>
  widgets.reduce((maxValue, widget) => Math.max(maxValue, widget.layout?.zIndex ?? 0), 0);

const getTopWidget = (widgets: WidgetInstance[]): WidgetInstance | null =>
  widgets.reduce<WidgetInstance | null>((currentTopWidget, widget) => {
    if (!currentTopWidget) {
      return widget;
    }

    return (widget.layout?.zIndex ?? 0) > (currentTopWidget.layout?.zIndex ?? 0)
      ? widget
      : currentTopWidget;
  }, null);

const normalizeWorkspaceWidgetZIndexes = (
  widgets: WidgetInstance[],
  focusedWidgetId?: string,
): Array<{ widgetId: string; zIndex: number }> => {
  const sortedWidgets = [...widgets].sort((left, right) => {
    if (left.id === focusedWidgetId) {
      return 1;
    }
    if (right.id === focusedWidgetId) {
      return -1;
    }

    const leftZIndex = left.layout?.zIndex ?? 0;
    const rightZIndex = right.layout?.zIndex ?? 0;
    if (leftZIndex !== rightZIndex) {
      return leftZIndex - rightZIndex;
    }

    return left.id.localeCompare(right.id);
  });

  return sortedWidgets.map((widget, index) => ({
    widgetId: widget.id,
    zIndex: index + 1,
  }));
};

const applyWidgetZIndexAssignments = (
  workspaces: Workspace[],
  assignments: WidgetZIndexAssignment[],
): Workspace[] => {
  const zIndexByWidgetId = new Map(assignments.map((assignment) => [assignment.widgetId, assignment.zIndex]));

  return workspaces.map((workspace) => {
    let hasChanges = false;
    const nextWidgets = workspace.widgets.map((widget) => {
      const nextZIndex = zIndexByWidgetId.get(widget.id);
      if (nextZIndex === undefined || (widget.layout?.zIndex ?? 0) === nextZIndex) {
        return widget;
      }

      hasChanges = true;
      return {
        ...widget,
        layout: {
          ...(widget.layout ?? DEFAULT_WIDGET_LAYOUT),
          zIndex: nextZIndex,
        },
      };
    });

    return hasChanges
      ? {
        ...workspace,
        widgets: nextWidgets,
      }
      : workspace;
  });
};

const persistZIndexAssignments = async (assignments: WidgetZIndexAssignment[]) => {
  await Promise.all(assignments.map((assignment) =>
    apiRequest(`/widgets/${assignment.widgetId}/layout`, {
      method: 'PATCH',
      body: { layout: { zIndex: assignment.zIndex } },
    })));
};

const clearPendingWorkspaceZIndexNormalization = (pageId: string) => {
  const pendingTimeout = pendingPageZIndexNormalizations.get(pageId);
  if (!pendingTimeout) {
    return;
  }

  clearTimeout(pendingTimeout);
  pendingPageZIndexNormalizations.delete(pageId);
};

const shouldNormalizeWorkspaceZIndexes = (widgets: WidgetInstance[], nextTopZIndex: number): boolean =>
  nextTopZIndex > Math.max(Z_INDEX_NORMALIZATION_BASE_THRESHOLD, widgets.length * 4);

const scheduleWorkspaceZIndexNormalization = (workspaceId: string, pageId: string) => {
  clearPendingWorkspaceZIndexNormalization(pageId);

  const timeout = setTimeout(async () => {
    pendingPageZIndexNormalizations.delete(pageId);

    const workspaceWidgets = getWorkspaceWidgets(workspaceId, pageId);
    if (workspaceWidgets.length === 0) {
      return;
    }

    const normalizedAssignments = normalizeWorkspaceWidgetZIndexes(workspaceWidgets);
    const changedAssignments = normalizedAssignments.filter((assignment) => {
      const targetWidget = workspaceWidgets.find((widget) => widget.id === assignment.widgetId);
      return (targetWidget?.layout?.zIndex ?? 0) !== assignment.zIndex;
    });
    if (changedAssignments.length === 0) {
      return;
    }

    const previousWorkspaces = useWorkspaceStore.getState().workspaces;
    useWorkspaceStore.setState((state) => ({
      workspaces: applyWidgetZIndexAssignments(state.workspaces, normalizedAssignments),
    }));

    try {
      await persistZIndexAssignments(changedAssignments);
    } catch (error) {
      console.error('Error compactando z-index de widgets', error);
      useWorkspaceStore.setState({ workspaces: previousWorkspaces });
      reportWorkspaceError('No se pudo compactar el orden visual de los widgets.');
    }
  }, Z_INDEX_NORMALIZATION_DEBOUNCE_MS);

  pendingPageZIndexNormalizations.set(pageId, timeout);
};

export const useWidgetStore = create<WidgetStore>()(() => ({
  addWidget: async (type, center) => {
    const { activeWorkspaceId } = useWorkspaceStore.getState();
    const activePageId = activeWorkspaceId
      ? useWorkspaceUIStore.getState().activePageIdByWorkspace[activeWorkspaceId] ?? null
      : null;
    if (!activeWorkspaceId) return null;
    if (!activePageId) return null;

    const widgetDef = WIDGET_CATALOG.find((widget) => widget.type === type);
    if (!widgetDef) return null;

    const targetCenter = center ?? DEFAULT_WORKSPACE_VIEWPORT_CENTER;
    const nextZIndex = getTopZIndex(getWorkspaceWidgets(activeWorkspaceId, activePageId)) + 1;
    const layout = {
      x: targetCenter.x - widgetDef.defaultWidth / 2,
      y: targetCenter.y - widgetDef.defaultHeight / 2,
      w: widgetDef.defaultWidth,
      h: widgetDef.defaultHeight,
      zIndex: nextZIndex,
    };

    try {
      const widget = await apiRequest<WidgetInstance>('/widgets/', {
        method: 'POST',
        body: {
          name: widgetDef.title,
          type,
          workspace_id: activeWorkspaceId,
          page_id: activePageId,
          config: getDefaultWidgetConfig(type),
          layout,
        },
      });

      useWorkspaceStore.setState((state) => ({
        workspaces: appendWidgetToWorkspace(state.workspaces, activeWorkspaceId, widget),
      }));
      if (type === 'kanban') {
        await syncKanbanWorkflowInStore(activeWorkspaceId);
      }
      return widget;
    } catch (error) {
      console.error(error);
      return null;
    }
  },

  archiveWidget: async (widgetId) => {
    const previousState = useWorkspaceStore.getState().workspaces;
    const wasFocused = useWorkspaceUIStore.getState().focusedWidgetId === widgetId;
    const widget = getWidgetById(widgetId);

    useWorkspaceStore.setState((state) => ({
      workspaces: removeWidgetFromWorkspaces(state.workspaces, widgetId),
    }));
    if (widget?.page_id) {
      clearPendingWorkspaceZIndexNormalization(widget.page_id);
    }
    if (wasFocused) {
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
    }

    try {
      await apiRequest(`/widgets/${widgetId}/archive`, { method: 'PATCH' });
      if (widget?.type === 'kanban') {
        await syncKanbanWorkflowInStore(widget.workspace_id);
      }
    } catch (error) {
      console.error('Error archivando widget', error);
      useWorkspaceStore.setState({ workspaces: previousState });
      if (wasFocused) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(widgetId);
      }
    }
  },

  bringWidgetToFront: async (widgetId) => {
    useWorkspaceStore.setState({ error: undefined });
    const widget = getWidgetById(widgetId);
    if (!widget?.workspace_id) {
      return;
    }

    const workspaceWidgets = getWorkspaceWidgets(widget.workspace_id, widget.page_id);
    const currentTopWidget = getTopWidget(workspaceWidgets);
    if (currentTopWidget?.id === widgetId) {
      return;
    }

    const previousWorkspaces = useWorkspaceStore.getState().workspaces;
    const nextZIndex = getTopZIndex(workspaceWidgets) + 1;

    updateWidgetInDomainStore(widgetId, (currentWidget) => ({
      ...currentWidget,
      layout: {
        ...(currentWidget.layout ?? DEFAULT_WIDGET_LAYOUT),
        zIndex: nextZIndex,
      },
    }));

    try {
      await apiRequest(`/widgets/${widgetId}/layout`, {
        method: 'PATCH',
        body: { layout: { zIndex: nextZIndex } },
      });
      if (widget.page_id && shouldNormalizeWorkspaceZIndexes(workspaceWidgets, nextZIndex)) {
        scheduleWorkspaceZIndexNormalization(widget.workspace_id, widget.page_id);
      }
    } catch (error) {
      console.error('Error trayendo widget al frente', error);
      useWorkspaceStore.setState({ workspaces: previousWorkspaces });
      reportWorkspaceError('No se pudo actualizar el orden visual del widget.');
    }
  },

  minimizeWidget: async (widgetId) => {
    const widget = getWidgetById(widgetId);
    if (!widget) {
      return;
    }

    const wasFocused = useWorkspaceUIStore.getState().focusedWidgetId === widgetId;
    if (wasFocused) {
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
    }

    try {
      await patchWidgetLayoutOptimistically(
        widgetId,
        {
          minimized: true,
          minimizedAt: new Date().toISOString(),
        },
        'No se pudo minimizar el widget. Se ha restaurado el estado anterior.',
      );
    } catch {
      if (wasFocused) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(widgetId);
      }
    }
  },

  moveWidget: async (widgetId, layout) => {
    const widget = getWidgetById(widgetId);
    if (!widget) {
      return;
    }

    useWorkspaceStore.setState({ error: undefined });
    let previousLayout: WidgetLayout | undefined;

    updateWidgetInDomainStore(widgetId, (widget) => {
      previousLayout = widget.layout;
      return { ...widget, layout };
    });

    try {
      await apiRequest(`/widgets/${widgetId}/layout`, {
        method: 'PATCH',
        body: { layout },
      });
    } catch (error) {
      console.error('Error moviendo widget', error);
      reportWorkspaceError('No se pudo mover el widget. Se ha restaurado la posición anterior.');
      updateWidgetInDomainStore(widgetId, (widget) => ({
        ...widget,
        layout: previousLayout,
      }));
    }
  },

  restoreMinimizedWidget: async (widgetId) => {
    try {
      await patchWidgetLayoutOptimistically(
        widgetId,
        {
          minimized: false,
          minimizedAt: null,
        },
        'No se pudo restaurar el widget minimizado. Se ha restaurado el estado anterior.',
      );
      await useWidgetStore.getState().bringWidgetToFront(widgetId);
      useWorkspaceUIStore.getState().setFocusedWidgetId(widgetId);
    } catch {
      // Error state already handled in patch helper.
    }
  },

  updateWidgetConfig: (widgetId, configPatch) => {
    useWorkspaceStore.setState({ error: undefined });
    const widget = getWidgetById(widgetId);
    updateWidgetConfigWithPersistence(
      widgetId,
      configPatch,
      updateWidgetInDomainStore,
      reportWorkspaceError,
      widget?.type === 'kanban'
        ? () => syncKanbanWorkflowInStore(widget.workspace_id)
        : undefined,
    );
  },

  renameWidget: async (widgetId, name) => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      return;
    }

    const previousWorkspaces = useWorkspaceStore.getState().workspaces;
    const previousWidget = previousWorkspaces
      .flatMap((workspace) => workspace.widgets)
      .find((widget) => widget.id === widgetId);

    if (!previousWidget || previousWidget.name === trimmedName) {
      return;
    }

    useWorkspaceStore.setState({ error: undefined });
    updateWidgetInDomainStore(widgetId, (widget) => ({ ...widget, name: trimmedName }));

    try {
      await apiRequest(`/widgets/${widgetId}`, {
        method: 'PATCH',
        body: { name: trimmedName },
      });
      if (previousWidget.type === 'kanban') {
        await syncKanbanWorkflowInStore(previousWidget.workspace_id);
      }
    } catch (error) {
      console.error('Error renombrando widget', error);
      useWorkspaceStore.setState({
        workspaces: previousWorkspaces,
        error: 'No se pudo renombrar el widget. Se ha restaurado el nombre anterior.',
      });
    }
  },

  restoreWidget: async (widgetId) => {
    try {
      const data = await apiRequest<{ widget: WidgetInstance }>(`/widgets/${widgetId}/restore`, {
        method: 'PATCH',
      });
      const widget = data.widget;

      useWorkspaceStore.setState((state) => ({
        workspaces: appendWidgetToWorkspace(state.workspaces, widget.workspace_id ?? '', widget),
      }));
      if (widget.type === 'kanban') {
        await syncKanbanWorkflowInStore(widget.workspace_id);
      }
    } catch (error) {
      console.error('Error restaurando widget', error);
    }
  },

  flushPendingWidgetSaves,
}));
