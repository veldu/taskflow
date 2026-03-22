import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import type { Workspace } from '../types/workspace';
import {
  createWorkspacePatch,
} from './workspaceStoreUtils';
import { useKanbanStore } from './useKanbanStore';
import { flushPendingWidgetSaves } from './workspaceWidgetPersistence';
import { useWorkspaceUIStore } from './useWorkspaceUIStore';

export type WorkspaceStore = {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  isLoading: boolean;
  error?: string;
  loadWorkspaces: () => Promise<void>;
  setActiveWorkspace: (id: string | null) => void;
  createWorkspace: (name?: string) => Promise<Workspace | null>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  togglePin: (workspaceId: string) => Promise<void>;
  renameWorkspace: (workspaceId: string, name: string) => Promise<void>;
};

export const useWorkspaceStore = create<WorkspaceStore>()((set, get) => {
  return {
    workspaces: [],
    activeWorkspaceId: null,
    isLoading: false,
    error: undefined,

    loadWorkspaces: async () => {
      await flushPendingWidgetSaves();
      set({ isLoading: true, error: undefined });
      try {
        const workspaces = await apiRequest<Workspace[]>('/workspaces/');
        set((state) => {
          const stillExists = workspaces.some((ws) => ws.id === state.activeWorkspaceId);
          const activeWorkspaceId = stillExists ? state.activeWorkspaceId : (workspaces[0]?.id ?? null);
          return {
            workspaces,
            activeWorkspaceId,
            isLoading: false,
          };
        });
        useKanbanStore.getState().resetKanbanCachePreservingRequestVersions();
      } catch (error: any) {
        console.error(error);
        set({ isLoading: false, error: error?.message ?? 'Error desconocido' });
      }
    },

    setActiveWorkspace: (id: string | null) => {
      void flushPendingWidgetSaves();
      useKanbanStore.getState().clearKanbanCache();
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      set({ activeWorkspaceId: id });
    },

    createWorkspace: async (name = 'Espacio de Trabajo') => {
      try {
        const workspace = await apiRequest<Workspace>('/workspaces/', {
          method: 'POST',
          body: { name },
        });
        useKanbanStore.getState().clearKanbanCache();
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
      useKanbanStore.getState().clearKanbanCache();
      const focusedWidgetId = useWorkspaceUIStore.getState().focusedWidgetId;
      set((state) => {
        const remainingWorkspaces = state.workspaces.filter((ws) => ws.id !== workspaceId);
        return {
          workspaces: remainingWorkspaces,
          activeWorkspaceId:
            state.activeWorkspaceId === workspaceId
              ? remainingWorkspaces[0]?.id ?? null
              : state.activeWorkspaceId,
        };
      });
      if (get().activeWorkspaceId === workspaceId || focusedWidgetId) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      }

      try {
        await apiRequest(`/workspaces/${workspaceId}`, { method: 'DELETE' });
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
        await apiRequest(`/workspaces/${workspaceId}`, {
          method: 'PATCH',
          body: { is_pinned: newPin },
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
        await apiRequest(`/workspaces/${workspaceId}`, {
          method: 'PATCH',
          body: { name },
        });
      } catch (error) {
        console.error('Error renombrando workspace', error);
      }
    },
  };
});
