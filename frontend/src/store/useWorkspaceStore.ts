import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import type { Workspace } from '../types/workspace';
import {
  createWorkspacePatch,
} from './workspaceStoreUtils';
import { useTaskStore } from './useTaskStore';
import { useTaskTypeStore } from './useTaskTypeStore';
import { useWorkflowStore } from './useWorkflowStore';
import { useInitiativeStore } from './useInitiativeStore';
import { flushPendingWidgetSaves } from './workspaceWidgetPersistence';
import { useWorkspaceUIStore } from './useWorkspaceUIStore';
import { useCalendarStore } from './useCalendarStore';

export type WorkspaceStore = {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  isLoading: boolean;
  error?: string;
  clearError: () => void;
  loadWorkspaces: (preferredWorkspaceId?: string | null) => Promise<void>;
  setActiveWorkspace: (id: string | null) => void;
  hydrateWorkspace: (workspace: Workspace) => Promise<void>;
  createWorkspace: (name?: string) => Promise<Workspace | null>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  togglePin: (workspaceId: string) => Promise<void>;
  renameWorkspace: (workspaceId: string, name: string) => Promise<void>;
};

const preloadWorkspaceResources = async (workspaceId: string) => {
  await Promise.all([
    useTaskStore.getState().loadWorkspaceTasks(workspaceId),
    useTaskTypeStore.getState().loadWorkspaceTaskTypes(workspaceId),
    useWorkflowStore.getState().loadWorkspaceWorkflows(workspaceId),
    useInitiativeStore.getState().loadWorkspaceInitiatives(workspaceId),
    useCalendarStore.getState().ensureTrackerBootstrap(workspaceId),
  ]);
};

export const useWorkspaceStore = create<WorkspaceStore>()((set, get) => {
  return {
    workspaces: [],
    activeWorkspaceId: null,
    isLoading: true,
    error: undefined,
    clearError: () => set({ error: undefined }),

    loadWorkspaces: async (preferredWorkspaceId = null) => {
      set({ isLoading: true, error: undefined });
      await flushPendingWidgetSaves();
      try {
        const workspaces = await apiRequest<Workspace[]>('/workspaces/');
        const previousActiveWorkspaceId = get().activeWorkspaceId;
        const lastActiveWorkspaceId = useWorkspaceUIStore.getState().lastActiveWorkspaceId;
        const preferredActiveWorkspaceId = preferredWorkspaceId ?? previousActiveWorkspaceId ?? lastActiveWorkspaceId;
        const activeWorkspaceId = workspaces.some((ws) => ws.id === preferredActiveWorkspaceId)
          ? (preferredActiveWorkspaceId ?? null)
          : (workspaces[0]?.id ?? null);

        if (activeWorkspaceId) {
          await preloadWorkspaceResources(activeWorkspaceId);
        }

        set({
          workspaces,
          activeWorkspaceId,
          isLoading: false,
        });
        if (activeWorkspaceId) {
          useWorkspaceUIStore.getState().registerOpenedWorkspace(activeWorkspaceId);
        } else {
          useWorkspaceUIStore.getState().setLastActiveWorkspaceId(null);
        }
      } catch (error) {
        console.error(error);
        const message = error instanceof Error ? error.message : 'Error desconocido';
        set({ isLoading: false, error: message });
      }
    },

    setActiveWorkspace: (id: string | null) => {
      const currentActiveWorkspaceId = get().activeWorkspaceId;
      if (currentActiveWorkspaceId === id) {
        return;
      }

      if (!id) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(null);
        useWorkspaceUIStore.getState().closeTaskDetails();
        useWorkspaceUIStore.getState().closeEpicModal();
        useWorkspaceUIStore.getState().setLastActiveWorkspaceId(null);
        set({ activeWorkspaceId: null });
        return;
      }

      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      useWorkspaceUIStore.getState().closeTaskDetails();
      useWorkspaceUIStore.getState().closeEpicModal();
      useWorkspaceUIStore.getState().registerOpenedWorkspace(id);
      set({ activeWorkspaceId: id });

      void (async () => {
        await flushPendingWidgetSaves();
        await preloadWorkspaceResources(id);
      })();
    },

    hydrateWorkspace: async (workspace) => {
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      useWorkspaceUIStore.getState().closeTaskDetails();
      useWorkspaceUIStore.getState().closeEpicModal();
      await preloadWorkspaceResources(workspace.id);

      set((state) => {
        const existingWorkspace = state.workspaces.find((item) => item.id === workspace.id);
        const nextWorkspaces = existingWorkspace
          ? state.workspaces.map((item) => (item.id === workspace.id ? workspace : item))
          : [...state.workspaces, workspace];

        return {
          workspaces: nextWorkspaces,
          activeWorkspaceId: workspace.id,
          isLoading: false,
          error: undefined,
        };
      });

      useWorkspaceUIStore.getState().registerOpenedWorkspace(workspace.id);
    },

    createWorkspace: async (name = 'Espacio de Trabajo') => {
      try {
        const workspace = await apiRequest<Workspace>('/workspaces/', {
          method: 'POST',
          body: { name },
        });
        set((state) => ({
          workspaces: [...state.workspaces, workspace],
          activeWorkspaceId: workspace.id,
        }));
        useWorkspaceUIStore.getState().registerOpenedWorkspace(workspace.id);
        return workspace;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    deleteWorkspace: async (workspaceId: string) => {
      const previousWorkspaces = get().workspaces;
      const previousActiveWorkspaceId = get().activeWorkspaceId;
      const previousFocusedWidgetId = useWorkspaceUIStore.getState().focusedWidgetId;

      set({ error: undefined });
      useTaskStore.getState().removeWorkspaceTaskCache(workspaceId);
      useTaskTypeStore.getState().removeWorkspaceTaskTypeCache(workspaceId);
      useWorkflowStore.getState().removeWorkspaceWorkflowCache(workspaceId);
      useInitiativeStore.getState().removeWorkspaceInitiativeCache(workspaceId);
      useCalendarStore.getState().invalidateWorkspaceCalendar(workspaceId);
      useWorkspaceUIStore.getState().clearWorkspaceViewport(workspaceId);
      const remainingWorkspaces = previousWorkspaces.filter((ws) => ws.id !== workspaceId);
      const nextActiveWorkspaceId =
        previousActiveWorkspaceId === workspaceId
          ? remainingWorkspaces[0]?.id ?? null
          : previousActiveWorkspaceId;

      set({
        workspaces: remainingWorkspaces,
        activeWorkspaceId: nextActiveWorkspaceId,
      });
      useWorkspaceUIStore.getState().removeRecentWorkspace(workspaceId);
      if (nextActiveWorkspaceId) {
        useWorkspaceUIStore.getState().registerOpenedWorkspace(nextActiveWorkspaceId);
      }
      if (previousActiveWorkspaceId === workspaceId || previousFocusedWidgetId) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      }

      try {
        await apiRequest(`/workspaces/${workspaceId}`, { method: 'DELETE' });
      } catch (error) {
        console.error(error);
        set({
          workspaces: previousWorkspaces,
          activeWorkspaceId: previousActiveWorkspaceId,
          error: 'No se pudo eliminar el espacio. Se ha restaurado el estado anterior.',
        });
        useWorkspaceUIStore.getState().setFocusedWidgetId(previousFocusedWidgetId);
        if (previousActiveWorkspaceId) {
          useWorkspaceUIStore.getState().registerOpenedWorkspace(previousActiveWorkspaceId);
        }
      }
    },

    togglePin: async (workspaceId: string) => {
      const workspace = get().workspaces.find((ws) => ws.id === workspaceId);
      if (!workspace) return;

      const previousWorkspaces = get().workspaces;
      const newPin = !workspace.is_pinned;
      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces
          .map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { is_pinned: newPin }) : ws))
          .sort((a, b) => (a.is_pinned === b.is_pinned ? 0 : a.is_pinned ? -1 : 1)),
      }));

      try {
        await apiRequest(`/workspaces/${workspaceId}`, {
          method: 'PATCH',
          body: { is_pinned: newPin },
        });
      } catch (error) {
        console.error('Error al pinear workspace', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo actualizar el pin del espacio. Se ha restaurado el estado anterior.',
        });
      }
    },

    renameWorkspace: async (workspaceId: string, name: string) => {
      const previousWorkspaces = get().workspaces;

      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces.map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { name }) : ws)),
      }));

      try {
        await apiRequest(`/workspaces/${workspaceId}`, {
          method: 'PATCH',
          body: { name },
        });
      } catch (error) {
        console.error('Error renombrando workspace', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo renombrar el espacio. Se ha restaurado el estado anterior.',
        });
      }
    },
  };
});
