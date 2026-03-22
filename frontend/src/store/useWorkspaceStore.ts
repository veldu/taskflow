import { create } from 'zustand';
import type { Workspace } from '../types/workspace';
import type { KanbanTaskEntity, WidgetInstance, WidgetLayout } from '../types/widget';
import { WIDGET_CATALOG } from '../lib/widgetCatalog';
import { createDefaultKanbanConfig } from '../features/KanbanWidget/kanbanUtils';
import { createDefaultChecklistConfig } from '../features/ChecklistWidget/checklistUtils';
import { createDefaultClockConfig } from '../features/ClockWidget/clockUtils';
import {
  createKanbanTaskRequest,
  deleteKanbanTaskRequest,
  fetchKanbanTasks,
  moveKanbanTaskRequest,
  updateKanbanTaskRequest,
} from '../features/KanbanWidget/kanbanApi';
import {
  applyTaskMoveLocally,
  removeKanbanTask,
  upsertKanbanTask,
} from '../features/KanbanWidget/kanbanStoreHelpers';

const BASE_API = 'http://localhost:8000/api';

const getDefaultWidgetConfig = (type: string): WidgetInstance['config'] => {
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

  return {};
};

const getDefaultWidgetName = (type: string): string => {
  if (type === 'kanban') {
    return 'Nuevo Kanban';
  }

  if (type === 'checklist') {
    return 'Nueva Checklist';
  }

  if (type === 'clock') {
    return 'Nuevo Reloj';
  }

  return 'Nueva Nota';
};

const getDefaultWidgetLayout = (type: string): WidgetLayout => {
  const widgetDef = WIDGET_CATALOG.find((widget) => widget.type === type);
  return {
    x: 500,
    y: 400,
    w: widgetDef?.defaultWidth ?? 550,
    h: widgetDef?.defaultHeight ?? 600,
    zIndex: 100,
  };
};

export type WorkspaceStore = {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  isLoading: boolean;
  error?: string;
  focusedWidgetId: string | null;
  kanbanTasksByBoard: Record<string, KanbanTaskEntity[]>;
  kanbanTasksLoadingByBoard: Record<string, boolean>;
  kanbanTasksLoadedByBoard: Record<string, boolean>;

  loadWorkspaces: () => Promise<void>;
  setActiveWorkspace: (id: string | null) => void;
  setFocusedWidgetId: (id: string | null) => void;
  createWorkspace: (name?: string) => Promise<Workspace | null>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  togglePin: (workspaceId: string) => Promise<void>;
  renameWorkspace: (workspaceId: string, name: string) => Promise<void>;
  addWidget: (type: string, center?: { x: number; y: number }) => Promise<WidgetInstance | null>;
  archiveWidget: (widgetId: string) => Promise<void>;
  moveWidget: (widgetId: string, layout: WidgetLayout) => Promise<void>;
  updateWidgetConfig: (widgetId: string, configPatch: Record<string, unknown>) => void;
  loadKanbanTasks: (boardId: string, force?: boolean) => Promise<void>;
  createKanbanTask: (boardId: string, columnId: string) => Promise<void>;
  updateKanbanTask: (taskId: string, boardId: string, patch: { title?: string; description?: string; due_date?: string | null; tags?: KanbanTaskEntity['tags'] }) => Promise<void>;
  moveKanbanTask: (taskId: string, boardId: string, targetColumnId: string, targetIndex: number) => Promise<void>;
  deleteKanbanTask: (taskId: string, boardId: string) => Promise<void>;
  applyAIOperation: (operation: string, widgetId: string, patch: Record<string, any>) => void;
  restoreWidget: (widgetId: string) => Promise<void>;
};

const createWorkspacePatch = (workspace: Workspace, patch: Partial<Workspace>): Workspace => ({
  ...workspace,
  ...patch,
});

export const useWorkspaceStore = create<WorkspaceStore>()((set, get) => {
  type PendingWidgetSave = {
    timeout: ReturnType<typeof setTimeout>;
    config: Record<string, unknown>;
  };

  const pendingWidgetSaves = new Map<string, PendingWidgetSave>();
  const kanbanRequestVersionByBoard = new Map<string, number>();

  const updateWidgetInStore = (widgetId: string, updater: (widget: WidgetInstance) => WidgetInstance) => {
    set((state) => {
      const workspaces = state.workspaces.map((ws) => ({
        ...ws,
        widgets: ws.widgets.map((widget) => (widget.id === widgetId ? updater(widget) : widget)),
      }));
      return { ...state, workspaces };
    });
  };

  const setKanbanTasksForBoard = (
    boardId: string,
    updater: (tasks: KanbanTaskEntity[]) => KanbanTaskEntity[],
  ) => {
    set((state) => ({
      kanbanTasksByBoard: {
        ...state.kanbanTasksByBoard,
        [boardId]: updater(state.kanbanTasksByBoard[boardId] ?? []),
      },
    }));
  };

  const clearKanbanCache = () => {
    kanbanRequestVersionByBoard.clear();
    set({
      kanbanTasksByBoard: {},
      kanbanTasksLoadingByBoard: {},
      kanbanTasksLoadedByBoard: {},
    });
  };

  const removeKanbanBoardCache = (boardId: string) => {
    kanbanRequestVersionByBoard.delete(boardId);
    set((state) => ({
      kanbanTasksByBoard: Object.fromEntries(
        Object.entries(state.kanbanTasksByBoard).filter(([currentBoardId]) => currentBoardId !== boardId),
      ),
      kanbanTasksLoadingByBoard: Object.fromEntries(
        Object.entries(state.kanbanTasksLoadingByBoard).filter(([currentBoardId]) => currentBoardId !== boardId),
      ),
      kanbanTasksLoadedByBoard: Object.fromEntries(
        Object.entries(state.kanbanTasksLoadedByBoard).filter(([currentBoardId]) => currentBoardId !== boardId),
      ),
    }));
  };

  const saveWidgetConfig = async (widgetId: string, config: Record<string, unknown>) => {
    try {
      await fetch(`${BASE_API}/widgets/${widgetId}/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });
    } catch (error) {
      console.error('Error al guardar widget config', error);
    }
  };

  const flushPendingWidgetSaves = async () => {
    const saves = Array.from(pendingWidgetSaves.entries());
    pendingWidgetSaves.clear();

    for (const [widgetId, { timeout, config }] of saves) {
      clearTimeout(timeout);
      await saveWidgetConfig(widgetId, config);
    }
  };

  return {
    workspaces: [],
    activeWorkspaceId: null,
    focusedWidgetId: null,
    kanbanTasksByBoard: {},
    kanbanTasksLoadingByBoard: {},
    kanbanTasksLoadedByBoard: {},
    isLoading: false,
    error: undefined,

    setFocusedWidgetId: (id: string | null) => set({ focusedWidgetId: id }),

    loadWorkspaces: async () => {
      await flushPendingWidgetSaves();
      set({ isLoading: true, error: undefined });
      try {
        const res = await fetch(`${BASE_API}/workspaces/`);
        if (!res.ok) throw new Error(`Error cargando workspaces: ${res.status}`);
        const workspaces: Workspace[] = await res.json();
        kanbanRequestVersionByBoard.clear();
        set((state) => {
          const stillExists = workspaces.some((ws) => ws.id === state.activeWorkspaceId);
          const activeWorkspaceId = stillExists ? state.activeWorkspaceId : (workspaces[0]?.id ?? null);
          return {
            workspaces,
            activeWorkspaceId,
            isLoading: false,
            kanbanTasksByBoard: {},
            kanbanTasksLoadingByBoard: {},
            kanbanTasksLoadedByBoard: {},
          };
        });
      } catch (error: any) {
        console.error(error);
        set({ isLoading: false, error: error?.message ?? 'Error desconocido' });
      }
    },

    setActiveWorkspace: (id: string | null) => {
      void flushPendingWidgetSaves();
      clearKanbanCache();
      set({ activeWorkspaceId: id, focusedWidgetId: null });
    },

    createWorkspace: async (name = 'Espacio de Trabajo') => {
      try {
        const res = await fetch(`${BASE_API}/workspaces/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) throw new Error(`Error creando workspace: ${res.status}`);
        const workspace: Workspace = await res.json();
        clearKanbanCache();
        set((state) => ({
          workspaces: [...state.workspaces, workspace],
          activeWorkspaceId: workspace.id,
        }));
        return workspace;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    deleteWorkspace: async (workspaceId: string) => {
      clearKanbanCache();
      set((state) => ({
        workspaces: state.workspaces.filter((ws) => ws.id !== workspaceId),
        activeWorkspaceId: state.activeWorkspaceId === workspaceId ? state.workspaces[0]?.id ?? null : state.activeWorkspaceId,
        focusedWidgetId: state.activeWorkspaceId === workspaceId ? null : state.focusedWidgetId,
      }));

      try {
        const res = await fetch(`${BASE_API}/workspaces/${workspaceId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error(`Error eliminando workspace: ${res.status}`);
      } catch (error) {
        console.error(error);
      }
    },

    togglePin: async (workspaceId: string) => {
      const workspace = get().workspaces.find((ws) => ws.id === workspaceId);
      if (!workspace) return;

      const newPin = !workspace.is_pinned;
      set((state) => ({
        workspaces: state.workspaces
          .map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { is_pinned: newPin }) : ws))
          .sort((a, b) => (a.is_pinned === b.is_pinned ? 0 : a.is_pinned ? -1 : 1)),
      }));

      try {
        await fetch(`${BASE_API}/workspaces/${workspaceId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_pinned: newPin }),
        });
      } catch (error) {
        console.error('Error al pinear workspace', error);
      }
    },

    renameWorkspace: async (workspaceId: string, name: string) => {
      set((state) => ({
        workspaces: state.workspaces.map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { name }) : ws)),
      }));

      try {
        await fetch(`${BASE_API}/workspaces/${workspaceId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
      } catch (error) {
        console.error('Error renombrando workspace', error);
      }
    },

    addWidget: async (type: string, center?: { x: number; y: number }) => {
      const activeId = get().activeWorkspaceId;
      if (!activeId) return null;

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
        const res = await fetch(`${BASE_API}/widgets/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: widgetDef.title,
            type,
            workspace_id: activeId,
            config: getDefaultWidgetConfig(type),
            layout,
          }),
        });
        if (!res.ok) throw new Error(`Error creando widget: ${res.status}`);
        const widget: WidgetInstance = await res.json();

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === activeId ? { ...ws, widgets: [...ws.widgets, widget] } : ws,
          ),
        }));
        return widget;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    archiveWidget: async (widgetId: string) => {
      const previousState = get().workspaces;
      const wasFocused = get().focusedWidgetId === widgetId;

      removeKanbanBoardCache(widgetId);
      set((state) => ({
        workspaces: state.workspaces.map((ws) => ({
          ...ws,
          widgets: ws.widgets.filter((widget) => widget.id !== widgetId),
        })),
        focusedWidgetId: wasFocused ? null : state.focusedWidgetId,
      }));

      try {
        const res = await fetch(`${BASE_API}/widgets/${widgetId}/archive`, { method: 'PATCH' });
        if (!res.ok) throw new Error(`Error archivando widget: ${res.status}`);
      } catch (error) {
        console.error('Error archivando widget', error);
        set({ workspaces: previousState, focusedWidgetId: wasFocused ? widgetId : get().focusedWidgetId });
      }
    },

    moveWidget: async (widgetId: string, layout: WidgetLayout) => {
      updateWidgetInStore(widgetId, (widget) => ({ ...widget, layout }));

      try {
        await fetch(`${BASE_API}/widgets/${widgetId}/layout`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ layout }),
        });
      } catch (error) {
        console.error('Error moviendo widget', error);
      }
    },

    updateWidgetConfig: (widgetId: string, configPatch: Record<string, unknown>) => {
      updateWidgetInStore(widgetId, (widget) => {
        const updatedConfig = { ...widget.config, ...configPatch };

        const existing = pendingWidgetSaves.get(widgetId);
        if (existing) {
          clearTimeout(existing.timeout);
        }

        const timeout = setTimeout(async () => {
          const pendingSave = pendingWidgetSaves.get(widgetId);
          if (!pendingSave) return;

          await saveWidgetConfig(widgetId, pendingSave.config);
          pendingWidgetSaves.delete(widgetId);
        }, 800);

        pendingWidgetSaves.set(widgetId, { timeout, config: updatedConfig });

        return { ...widget, config: updatedConfig };
      });
    },

    loadKanbanTasks: async (boardId: string, force = false) => {
      if (!force && get().kanbanTasksLoadedByBoard[boardId]) {
        return;
      }

      const requestVersion = (kanbanRequestVersionByBoard.get(boardId) ?? 0) + 1;
      kanbanRequestVersionByBoard.set(boardId, requestVersion);

      set((state) => ({
        kanbanTasksLoadingByBoard: {
          ...state.kanbanTasksLoadingByBoard,
          [boardId]: true,
        },
      }));

      try {
        const tasks = await fetchKanbanTasks(boardId);
        if (kanbanRequestVersionByBoard.get(boardId) !== requestVersion) {
          return;
        }

        set((state) => ({
          kanbanTasksByBoard: {
            ...state.kanbanTasksByBoard,
            [boardId]: tasks,
          },
          kanbanTasksLoadingByBoard: {
            ...state.kanbanTasksLoadingByBoard,
            [boardId]: false,
          },
          kanbanTasksLoadedByBoard: {
            ...state.kanbanTasksLoadedByBoard,
            [boardId]: true,
          },
        }));
      } catch (error) {
        console.error('Error cargando tareas kanban', error);
        if (kanbanRequestVersionByBoard.get(boardId) !== requestVersion) {
          return;
        }
        set((state) => ({
          kanbanTasksLoadingByBoard: {
            ...state.kanbanTasksLoadingByBoard,
            [boardId]: false,
          },
        }));
      }
    },

    createKanbanTask: async (boardId: string, columnId: string) => {
      try {
        const task = await createKanbanTaskRequest(boardId, {
          column_id: columnId,
          title: 'Nueva tarea',
          description: '',
        });
        setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, task));
        set((state) => ({
          kanbanTasksLoadedByBoard: {
            ...state.kanbanTasksLoadedByBoard,
            [boardId]: true,
          },
        }));
      } catch (error) {
        console.error('Error creando tarea kanban', error);
      }
    },

    updateKanbanTask: async (taskId: string, boardId: string, patch: { title?: string; description?: string; due_date?: string | null; tags?: KanbanTaskEntity['tags'] }) => {
      const previousTasks = get().kanbanTasksByBoard[boardId] ?? [];
      const targetTask = previousTasks.find((task) => task.id === taskId);
      if (!targetTask) {
        return;
      }

      const optimisticTask: KanbanTaskEntity = {
        ...targetTask,
        ...patch,
        updated_at: new Date().toISOString(),
      };

      setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, optimisticTask));

      try {
        const updatedTask = await updateKanbanTaskRequest(taskId, patch);
        setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, updatedTask));
      } catch (error) {
        console.error('Error actualizando tarea kanban', error);
        set((state) => ({
          kanbanTasksByBoard: {
            ...state.kanbanTasksByBoard,
            [boardId]: previousTasks,
          },
        }));
      }
    },

    moveKanbanTask: async (taskId: string, boardId: string, targetColumnId: string, targetIndex: number) => {
      const previousTasks = get().kanbanTasksByBoard[boardId] ?? [];
      const optimisticTasks = applyTaskMoveLocally(previousTasks, taskId, targetColumnId, targetIndex);

      set((state) => ({
        kanbanTasksByBoard: {
          ...state.kanbanTasksByBoard,
          [boardId]: optimisticTasks,
        },
      }));

      try {
        const updatedTask = await moveKanbanTaskRequest(taskId, {
          target_column_id: targetColumnId,
          target_index: targetIndex,
        });
        setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, updatedTask));
      } catch (error) {
        console.error('Error moviendo tarea kanban', error);
        set((state) => ({
          kanbanTasksByBoard: {
            ...state.kanbanTasksByBoard,
            [boardId]: previousTasks,
          },
        }));
        await get().loadKanbanTasks(boardId, true);
      }
    },

    deleteKanbanTask: async (taskId: string, boardId: string) => {
      const previousTasks = get().kanbanTasksByBoard[boardId] ?? [];
      setKanbanTasksForBoard(boardId, (tasks) => removeKanbanTask(tasks, taskId));

      try {
        await deleteKanbanTaskRequest(taskId);
      } catch (error) {
        console.error('Error borrando tarea kanban', error);
        set((state) => ({
          kanbanTasksByBoard: {
            ...state.kanbanTasksByBoard,
            [boardId]: previousTasks,
          },
        }));
      }
    },

    applyAIOperation: (operation: string, widgetId: string, patch: Record<string, any>) => {
      const activeId = get().activeWorkspaceId;
      if (!activeId) return;

      if (operation === 'CREATE') {
        const newWidget: WidgetInstance = {
          id: widgetId,
          type: patch.type || 'notes',
          name: patch.title || getDefaultWidgetName(patch.type || 'notes'),
          config: patch.config || getDefaultWidgetConfig(patch.type || 'notes'),
          layout: patch.layout || getDefaultWidgetLayout(patch.type || 'notes'),
        };

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === activeId ? { ...ws, widgets: [...ws.widgets, newWidget] } : ws,
          ),
        }));
      } else if (operation === 'UPDATE') {
        updateWidgetInStore(widgetId, (widget) => {
          if (patch.config !== undefined) {
            return {
              ...widget,
              name: patch.title ?? widget.name,
              config: patch.config,
            };
          }

          const newConfig = { ...widget.config };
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
      } else if (operation === 'KANBAN_TASK_CREATED' || operation === 'KANBAN_TASK_UPDATED' || operation === 'KANBAN_TASK_MOVED') {
        const task = patch.task as KanbanTaskEntity | undefined;
        if (!task) {
          return;
        }
        setKanbanTasksForBoard(widgetId, (tasks) => upsertKanbanTask(tasks, task));
      } else if (operation === 'KANBAN_TASK_DELETED') {
        const taskId = patch.task_id as string | undefined;
        if (!taskId) {
          return;
        }
        setKanbanTasksForBoard(widgetId, (tasks) => removeKanbanTask(tasks, taskId));
      } else if (operation === 'DELETE' || operation === 'ARCHIVE') {
        removeKanbanBoardCache(widgetId);
        set((state) => ({
          workspaces: state.workspaces.map((ws) => ({
            ...ws,
            widgets: ws.widgets.filter((widget) => widget.id !== widgetId),
          })),
          focusedWidgetId: state.focusedWidgetId === widgetId ? null : state.focusedWidgetId,
        }));
      } else if (operation === 'BULK_DELETE' || operation === 'BULK_ARCHIVE') {
        const targetType = patch.target_type || patch.type || 'all';
        if (targetType === 'kanban' || targetType === 'all') {
          clearKanbanCache();
        }
        set((state) => {
          const focusedWidget = state.focusedWidgetId
            ? state.workspaces.flatMap((ws) => ws.widgets).find((widget) => widget.id === state.focusedWidgetId)
            : null;
          const willDeleteFocused = focusedWidget && (targetType === 'all' || focusedWidget.type === targetType);

          return {
            workspaces: state.workspaces.map((ws) => ({
              ...ws,
              widgets: ws.widgets.filter((widget) => (targetType === 'all' ? false : widget.type !== targetType)),
            })),
            focusedWidgetId: willDeleteFocused ? null : state.focusedWidgetId,
          };
        });
      } else if (operation === 'BULK_UPDATE') {
        const targetType = patch.target_type;
        set((state) => ({
          workspaces: state.workspaces.map((ws) => ({
            ...ws,
            widgets: ws.widgets.map((widget) => {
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
      } else if (operation === 'RESTORE') {
        const restoredWidget: WidgetInstance = {
          id: widgetId,
          type: patch.type || 'notes',
          name: patch.title || getDefaultWidgetName(patch.type || 'notes'),
          config: patch.config || getDefaultWidgetConfig(patch.type || 'notes'),
          layout: patch.layout || getDefaultWidgetLayout(patch.type || 'notes'),
        };

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === activeId ? { ...ws, widgets: [...ws.widgets, restoredWidget] } : ws,
          ),
        }));
      } else if (operation === 'BULK_RESTORE') {
        void get().loadWorkspaces();
      }
    },

    restoreWidget: async (widgetId: string) => {
      try {
        const res = await fetch(`${BASE_API}/widgets/${widgetId}/restore`, {
          method: 'PATCH',
        });
        if (!res.ok) throw new Error(`Error restaurando widget: ${res.status}`);
        const data = await res.json();
        const widget = data.widget;

        const restoredWidget: WidgetInstance = {
          id: widget.id,
          type: widget.type,
          name: widget.name,
          config: widget.config,
          layout: widget.layout,
          workspace_id: widget.workspace_id,
        };

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === widget.workspace_id ? { ...ws, widgets: [...ws.widgets, restoredWidget] } : ws,
          ),
        }));
      } catch (error) {
        console.error('Error restaurando widget', error);
      }
    },
  };
});
