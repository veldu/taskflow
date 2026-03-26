import { create } from 'zustand';
import {
  createTaskTypeRequest,
  deleteTaskTypeRequest,
  fetchWorkspaceTaskTypes,
  updateTaskTypeRequest,
} from '../features/taskTypes/taskTypeApi';
import type { TaskTypeEntity } from '../types/taskType';

const upsertTaskType = (taskTypes: TaskTypeEntity[], nextTaskType: TaskTypeEntity): TaskTypeEntity[] => {
  const filtered = taskTypes.filter((taskType) => taskType.id !== nextTaskType.id);
  filtered.push(nextTaskType);
  return filtered.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
};

type TaskTypeStore = {
  taskTypesByWorkspace: Record<string, TaskTypeEntity[]>;
  taskTypesLoadingByWorkspace: Record<string, boolean>;
  taskTypesLoadedByWorkspace: Record<string, boolean>;
  clearTaskTypeCache: () => void;
  removeWorkspaceTaskTypeCache: (workspaceId: string) => void;
  loadWorkspaceTaskTypes: (workspaceId: string, force?: boolean) => Promise<void>;
  upsertTaskTypeInWorkspace: (workspaceId: string, taskType: TaskTypeEntity) => void;
  removeTaskTypeFromWorkspace: (workspaceId: string, taskTypeId: string) => void;
  createTaskType: (
    workspaceId: string,
    payload: {
      name: string;
      icon: string;
      color: string;
      default_workflow_id?: string | null;
    },
  ) => Promise<TaskTypeEntity>;
  updateTaskType: (
    workspaceId: string,
    taskTypeId: string,
    payload: {
      name?: string;
      icon?: string;
      color?: string;
      default_workflow_id?: string | null;
    },
  ) => Promise<TaskTypeEntity>;
  deleteTaskType: (workspaceId: string, taskTypeId: string) => Promise<void>;
};

const requestVersionByWorkspace = new Map<string, number>();

export const useTaskTypeStore = create<TaskTypeStore>()((set, get) => ({
  taskTypesByWorkspace: {},
  taskTypesLoadingByWorkspace: {},
  taskTypesLoadedByWorkspace: {},

  clearTaskTypeCache: () => {
    requestVersionByWorkspace.clear();
    set({
      taskTypesByWorkspace: {},
      taskTypesLoadingByWorkspace: {},
      taskTypesLoadedByWorkspace: {},
    });
  },

  removeWorkspaceTaskTypeCache: (workspaceId) => {
    requestVersionByWorkspace.delete(workspaceId);
    set((state) => ({
      taskTypesByWorkspace: Object.fromEntries(
        Object.entries(state.taskTypesByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      taskTypesLoadingByWorkspace: Object.fromEntries(
        Object.entries(state.taskTypesLoadingByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      taskTypesLoadedByWorkspace: Object.fromEntries(
        Object.entries(state.taskTypesLoadedByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
    }));
  },

  loadWorkspaceTaskTypes: async (workspaceId, force = false) => {
    if (!force && get().taskTypesLoadedByWorkspace[workspaceId]) {
      return;
    }

    const requestVersion = (requestVersionByWorkspace.get(workspaceId) ?? 0) + 1;
    requestVersionByWorkspace.set(workspaceId, requestVersion);

    set((state) => ({
      taskTypesLoadingByWorkspace: {
        ...state.taskTypesLoadingByWorkspace,
        [workspaceId]: true,
      },
    }));

    try {
      const taskTypes = await fetchWorkspaceTaskTypes(workspaceId);
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }

      set((state) => ({
        taskTypesByWorkspace: {
          ...state.taskTypesByWorkspace,
          [workspaceId]: taskTypes,
        },
        taskTypesLoadingByWorkspace: {
          ...state.taskTypesLoadingByWorkspace,
          [workspaceId]: false,
        },
        taskTypesLoadedByWorkspace: {
          ...state.taskTypesLoadedByWorkspace,
          [workspaceId]: true,
        },
      }));
    } catch (error) {
      console.error('Error cargando tipos de tarea del workspace', error);
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }
      set((state) => ({
        taskTypesLoadingByWorkspace: {
          ...state.taskTypesLoadingByWorkspace,
          [workspaceId]: false,
        },
      }));
    }
  },

  upsertTaskTypeInWorkspace: (workspaceId, taskType) => {
    set((state) => ({
      taskTypesByWorkspace: {
        ...state.taskTypesByWorkspace,
        [workspaceId]: upsertTaskType(state.taskTypesByWorkspace[workspaceId] ?? [], taskType),
      },
      taskTypesLoadedByWorkspace: {
        ...state.taskTypesLoadedByWorkspace,
        [workspaceId]: true,
      },
    }));
  },

  removeTaskTypeFromWorkspace: (workspaceId, taskTypeId) => {
    set((state) => ({
      taskTypesByWorkspace: {
        ...state.taskTypesByWorkspace,
        [workspaceId]: (state.taskTypesByWorkspace[workspaceId] ?? []).filter((taskType) => taskType.id !== taskTypeId),
      },
    }));
  },

  createTaskType: async (workspaceId, payload) => {
    const taskType = await createTaskTypeRequest(workspaceId, payload);
    get().upsertTaskTypeInWorkspace(workspaceId, taskType);
    return taskType;
  },

  updateTaskType: async (workspaceId, taskTypeId, payload) => {
    const taskType = await updateTaskTypeRequest(taskTypeId, payload);
    get().upsertTaskTypeInWorkspace(workspaceId, taskType);
    return taskType;
  },

  deleteTaskType: async (workspaceId, taskTypeId) => {
    await deleteTaskTypeRequest(taskTypeId);
    get().removeTaskTypeFromWorkspace(workspaceId, taskTypeId);
  },
}));
