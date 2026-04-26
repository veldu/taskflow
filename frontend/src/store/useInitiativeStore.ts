import { create } from 'zustand';
import {
  createInitiativeRequest,
  deleteInitiativeRequest,
  fetchWorkspaceInitiatives,
  updateInitiativeRequest,
} from '../features/temporal/temporalApi';
import type { InitiativeEntity } from '../types/temporal';
import { useTaskStore } from './useTaskStore';

const upsertInitiative = (items: InitiativeEntity[], nextItem: InitiativeEntity): InitiativeEntity[] => {
  const filtered = items.filter((item) => item.id !== nextItem.id);
  filtered.push(nextItem);
  return filtered.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
};

const clearInitiativeFromTasks = (
  tasks: ReturnType<typeof useTaskStore.getState>['tasksByWorkspace'][string] | undefined,
  initiativeId: string,
) => {
  if (!tasks) {
    return tasks;
  }

  const nextUpdatedAt = new Date().toISOString();
  return tasks.map((task) => (
    task.initiative_id === initiativeId
      ? {
        ...task,
        initiative_id: null,
        updated_at: nextUpdatedAt,
      }
      : task
  ));
};

type InitiativeStore = {
  initiativesByWorkspace: Record<string, InitiativeEntity[]>;
  initiativesLoadedByWorkspace: Record<string, boolean>;
  initiativesLoadingByWorkspace: Record<string, boolean>;
  loadWorkspaceInitiatives: (workspaceId: string, force?: boolean) => Promise<void>;
  removeWorkspaceInitiativeCache: (workspaceId: string) => void;
  createInitiative: (
    workspaceId: string,
    payload: {
      title: string;
      description?: string;
      color?: string | null;
      status?: InitiativeEntity['status'];
      target_date?: string | null;
    },
  ) => Promise<InitiativeEntity>;
  updateInitiative: (
    workspaceId: string,
    initiativeId: string,
    payload: {
      title?: string;
      description?: string;
      color?: string | null;
      status?: InitiativeEntity['status'];
      target_date?: string | null;
    },
  ) => Promise<void>;
  deleteInitiative: (workspaceId: string, initiativeId: string) => Promise<void>;
};

export const useInitiativeStore = create<InitiativeStore>()((set, get) => ({
  initiativesByWorkspace: {},
  initiativesLoadedByWorkspace: {},
  initiativesLoadingByWorkspace: {},

  loadWorkspaceInitiatives: async (workspaceId, force = false) => {
    if (!force && get().initiativesLoadedByWorkspace[workspaceId]) {
      return;
    }

    set((state) => ({
      initiativesLoadingByWorkspace: {
        ...state.initiativesLoadingByWorkspace,
        [workspaceId]: true,
      },
    }));

    try {
      const initiatives = await fetchWorkspaceInitiatives(workspaceId);
      set((state) => ({
        initiativesByWorkspace: {
          ...state.initiativesByWorkspace,
          [workspaceId]: initiatives,
        },
        initiativesLoadedByWorkspace: {
          ...state.initiativesLoadedByWorkspace,
          [workspaceId]: true,
        },
        initiativesLoadingByWorkspace: {
          ...state.initiativesLoadingByWorkspace,
          [workspaceId]: false,
        },
      }));
    } catch (error) {
      console.error('Error cargando initiatives', error);
      set((state) => ({
        initiativesLoadingByWorkspace: {
          ...state.initiativesLoadingByWorkspace,
          [workspaceId]: false,
        },
      }));
    }
  },

  removeWorkspaceInitiativeCache: (workspaceId) => {
    set((state) => ({
      initiativesByWorkspace: Object.fromEntries(
        Object.entries(state.initiativesByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      initiativesLoadedByWorkspace: Object.fromEntries(
        Object.entries(state.initiativesLoadedByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      initiativesLoadingByWorkspace: Object.fromEntries(
        Object.entries(state.initiativesLoadingByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
    }));
  },

  createInitiative: async (workspaceId, payload) => {
    const initiative = await createInitiativeRequest(workspaceId, payload);
    set((state) => ({
      initiativesByWorkspace: {
        ...state.initiativesByWorkspace,
        [workspaceId]: upsertInitiative(state.initiativesByWorkspace[workspaceId] ?? [], initiative),
      },
      initiativesLoadedByWorkspace: {
        ...state.initiativesLoadedByWorkspace,
        [workspaceId]: true,
      },
    }));
    return initiative;
  },

  updateInitiative: async (workspaceId, initiativeId, payload) => {
    const previousItems = get().initiativesByWorkspace[workspaceId] ?? [];
    const currentItem = previousItems.find((item) => item.id === initiativeId);
    if (!currentItem) {
      return;
    }

    const optimisticItem: InitiativeEntity = {
      ...currentItem,
      ...payload,
      updated_at: new Date().toISOString(),
    };

    set((state) => ({
      initiativesByWorkspace: {
        ...state.initiativesByWorkspace,
        [workspaceId]: upsertInitiative(state.initiativesByWorkspace[workspaceId] ?? [], optimisticItem),
      },
    }));

    try {
      const updatedItem = await updateInitiativeRequest(initiativeId, payload);
      set((state) => ({
        initiativesByWorkspace: {
          ...state.initiativesByWorkspace,
          [workspaceId]: upsertInitiative(state.initiativesByWorkspace[workspaceId] ?? [], updatedItem),
        },
      }));
    } catch (error) {
      console.error('Error actualizando initiative', error);
      set((state) => ({
        initiativesByWorkspace: {
          ...state.initiativesByWorkspace,
          [workspaceId]: previousItems,
        },
      }));
      await get().loadWorkspaceInitiatives(workspaceId, true);
    }
  },

  deleteInitiative: async (workspaceId, initiativeId) => {
    const previousItems = get().initiativesByWorkspace[workspaceId] ?? [];
    const previousTasks = useTaskStore.getState().tasksByWorkspace[workspaceId];
    set((state) => ({
      initiativesByWorkspace: {
        ...state.initiativesByWorkspace,
        [workspaceId]: previousItems.filter((item) => item.id !== initiativeId),
      },
    }));
    useTaskStore.setState((state) => ({
      tasksByWorkspace: {
        ...state.tasksByWorkspace,
        [workspaceId]: clearInitiativeFromTasks(state.tasksByWorkspace[workspaceId], initiativeId) ?? [],
      },
    }));

    try {
      await deleteInitiativeRequest(initiativeId);
    } catch (error) {
      console.error('Error borrando initiative', error);
      set((state) => ({
        initiativesByWorkspace: {
          ...state.initiativesByWorkspace,
          [workspaceId]: previousItems,
        },
      }));
      useTaskStore.setState((state) => ({
        tasksByWorkspace: {
          ...state.tasksByWorkspace,
          [workspaceId]: previousTasks ?? [],
        },
      }));
    }
  },
}));
