import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import { WIDGET_CATALOG } from '../lib/widgetCatalog';
import type { WidgetInstance, WidgetLayout } from '../types/widget';
import {
  appendWidgetToWorkspace,
  removeWidgetFromWorkspaces,
  updateWidgetInWorkspaces,
} from './workspaceDomainHelpers';
import { useKanbanStore } from './useKanbanStore';
import { useWorkspaceStore } from './useWorkspaceStore';
import { useWorkspaceUIStore } from './useWorkspaceUIStore';
import { getDefaultWidgetConfig } from './workspaceStoreUtils';
import {
  flushPendingWidgetSaves,
  updateWidgetConfigWithPersistence,
} from './workspaceWidgetPersistence';

type WidgetStore = {
  addWidget: (type: string, center?: { x: number; y: number }) => Promise<WidgetInstance | null>;
  archiveWidget: (widgetId: string) => Promise<void>;
  moveWidget: (widgetId: string, layout: WidgetLayout) => Promise<void>;
  updateWidgetConfig: (widgetId: string, configPatch: Record<string, unknown>) => void;
  restoreWidget: (widgetId: string) => Promise<void>;
  flushPendingWidgetSaves: () => Promise<void>;
};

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

export const useWidgetStore = create<WidgetStore>()(() => ({
  addWidget: async (type, center) => {
    const { activeWorkspaceId } = useWorkspaceStore.getState();
    if (!activeWorkspaceId) return null;

    const widgetDef = WIDGET_CATALOG.find((widget) => widget.type === type);
    if (!widgetDef) return null;

    const layout = {
      x: center ? center.x - widgetDef.defaultWidth / 2 : 100 + Math.random() * 50,
      y: center ? center.y - widgetDef.defaultHeight / 2 : 100 + Math.random() * 50,
      w: widgetDef.defaultWidth,
      h: widgetDef.defaultHeight,
      zIndex: 100,
    };

    try {
      const widget = await apiRequest<WidgetInstance>('/widgets/', {
        method: 'POST',
        body: {
          name: widgetDef.title,
          type,
          workspace_id: activeWorkspaceId,
          config: getDefaultWidgetConfig(type),
          layout,
        },
      });

      useWorkspaceStore.setState((state) => ({
        workspaces: appendWidgetToWorkspace(state.workspaces, activeWorkspaceId, widget),
      }));
      return widget;
    } catch (error) {
      console.error(error);
      return null;
    }
  },

  archiveWidget: async (widgetId) => {
    const previousState = useWorkspaceStore.getState().workspaces;
    const wasFocused = useWorkspaceUIStore.getState().focusedWidgetId === widgetId;

    useKanbanStore.getState().removeKanbanBoardCache(widgetId);
    useWorkspaceStore.setState((state) => ({
      workspaces: removeWidgetFromWorkspaces(state.workspaces, widgetId),
    }));
    if (wasFocused) {
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
    }

    try {
      await apiRequest(`/widgets/${widgetId}/archive`, { method: 'PATCH' });
    } catch (error) {
      console.error('Error archivando widget', error);
      useWorkspaceStore.setState({ workspaces: previousState });
      if (wasFocused) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(widgetId);
      }
    }
  },

  moveWidget: async (widgetId, layout) => {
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

  updateWidgetConfig: (widgetId, configPatch) => {
    useWorkspaceStore.setState({ error: undefined });
    updateWidgetConfigWithPersistence(
      widgetId,
      configPatch,
      updateWidgetInDomainStore,
      reportWorkspaceError,
    );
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
    } catch (error) {
      console.error('Error restaurando widget', error);
    }
  },

  flushPendingWidgetSaves,
}));
