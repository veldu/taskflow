import { create } from 'zustand';
import { deleteKanbanTaskRequest } from '../features/KanbanWidget/kanbanApi';
import { createTaskRequest, fetchWorkspaceTasks, updateTaskRequest } from '../features/tasks/taskApi';
import { normalizeTaskEntity } from '../features/tasks/taskEntity';
import { createWorkflowDefinitionsById } from '../features/workflows/workflowDefinition';
import type { TaskEntity } from '../types/widget';
import { useWorkflowStore } from './useWorkflowStore';
import { useWorkspaceStore } from './useWorkspaceStore';

const upsertTask = (tasks: TaskEntity[], nextTask: TaskEntity): TaskEntity[] => {
  const filtered = tasks.filter((task) => task.id !== nextTask.id);
  filtered.push(nextTask);
  return filtered.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
};

const removeTask = (tasks: TaskEntity[], taskId: string): TaskEntity[] =>
  tasks.filter((task) => task.id !== taskId);

const getOptimisticWorkflowSnapshot = (
  workspaceId: string,
  targetTask: TaskEntity,
  nextWorkflowId: string,
): TaskEntity['workflow'] => {
  const workspace = useWorkspaceStore.getState().workspaces.find((item) => item.id === workspaceId);
  const workspaceWidgets = workspace?.widgets ?? [];
  const workspaceWorkflows = useWorkflowStore.getState().workflowsByWorkspace[workspaceId] ?? [];
  const workflowDefinition = createWorkflowDefinitionsById(workspaceWorkflows, workspaceWidgets).get(nextWorkflowId);

  if (!workflowDefinition) {
    return targetTask.workflow;
  }

  return {
    id: nextWorkflowId,
    column_order: workflowDefinition.columnOrder,
    columns: workflowDefinition.columns,
    completion_mode: workflowDefinition.completionMode,
  };
};

type TaskStore = {
  tasksByWorkspace: Record<string, TaskEntity[]>;
  tasksLoadingByWorkspace: Record<string, boolean>;
  tasksLoadedByWorkspace: Record<string, boolean>;
  clearTaskCache: () => void;
  removeWorkspaceTaskCache: (workspaceId: string) => void;
  loadWorkspaceTasks: (workspaceId: string, force?: boolean) => Promise<void>;
  upsertTaskInWorkspace: (workspaceId: string, task: TaskEntity) => void;
  removeTaskFromWorkspace: (workspaceId: string, taskId: string) => void;
  deleteTask: (workspaceId: string, taskId: string) => Promise<void>;
  createTask: (
    workspaceId: string,
    payload: {
      title: string;
      description?: string;
      due_date?: string | null;
      tags?: TaskEntity['tags'];
      workflow_id?: string | null;
      task_type_id?: string | null;
      initiative_id?: string | null;
      estimate_minutes?: number | null;
    },
  ) => Promise<TaskEntity>;
  updateTask: (
    workspaceId: string,
    taskId: string,
    patch: {
      title?: string;
      description?: string;
      completed?: boolean;
      due_date?: string | null;
      tags?: TaskEntity['tags'];
      workflow_id?: string;
      current_state_id?: string;
      task_type_id?: string | null;
      initiative_id?: string | null;
      estimate_minutes?: number | null;
      tracked_minutes?: number;
    },
  ) => Promise<void>;
};

const requestVersionByWorkspace = new Map<string, number>();

export const useTaskStore = create<TaskStore>()((set, get) => ({
  tasksByWorkspace: {},
  tasksLoadingByWorkspace: {},
  tasksLoadedByWorkspace: {},

  clearTaskCache: () => {
    requestVersionByWorkspace.clear();
    set({
      tasksByWorkspace: {},
      tasksLoadingByWorkspace: {},
      tasksLoadedByWorkspace: {},
    });
  },

  removeWorkspaceTaskCache: (workspaceId) => {
    requestVersionByWorkspace.delete(workspaceId);
    set((state) => ({
      tasksByWorkspace: Object.fromEntries(
        Object.entries(state.tasksByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      tasksLoadingByWorkspace: Object.fromEntries(
        Object.entries(state.tasksLoadingByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      tasksLoadedByWorkspace: Object.fromEntries(
        Object.entries(state.tasksLoadedByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
    }));
  },

  loadWorkspaceTasks: async (workspaceId, force = false) => {
    if (!force && get().tasksLoadedByWorkspace[workspaceId]) {
      return;
    }

    const requestVersion = (requestVersionByWorkspace.get(workspaceId) ?? 0) + 1;
    requestVersionByWorkspace.set(workspaceId, requestVersion);

    set((state) => ({
      tasksLoadingByWorkspace: {
        ...state.tasksLoadingByWorkspace,
        [workspaceId]: true,
      },
    }));

    try {
      const tasks = (await fetchWorkspaceTasks(workspaceId)).map((task) => normalizeTaskEntity(task));
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }

      set((state) => ({
        tasksByWorkspace: {
          ...state.tasksByWorkspace,
          [workspaceId]: tasks,
        },
        tasksLoadingByWorkspace: {
          ...state.tasksLoadingByWorkspace,
          [workspaceId]: false,
        },
        tasksLoadedByWorkspace: {
          ...state.tasksLoadedByWorkspace,
          [workspaceId]: true,
        },
      }));
    } catch (error) {
      console.error('Error cargando tareas del workspace', error);
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }
      set((state) => ({
        tasksLoadingByWorkspace: {
          ...state.tasksLoadingByWorkspace,
          [workspaceId]: false,
        },
      }));
    }
  },

  upsertTaskInWorkspace: (workspaceId, task) => {
    const normalizedTask = normalizeTaskEntity(task);
    set((state) => ({
      tasksByWorkspace: {
        ...state.tasksByWorkspace,
        [workspaceId]: upsertTask(state.tasksByWorkspace[workspaceId] ?? [], normalizedTask),
      },
      tasksLoadedByWorkspace: {
        ...state.tasksLoadedByWorkspace,
        [workspaceId]: true,
      },
    }));
  },

  removeTaskFromWorkspace: (workspaceId, taskId) => {
    set((state) => ({
      tasksByWorkspace: {
        ...state.tasksByWorkspace,
        [workspaceId]: removeTask(state.tasksByWorkspace[workspaceId] ?? [], taskId),
      },
    }));
  },

  deleteTask: async (workspaceId, taskId) => {
    const previousTasks = get().tasksByWorkspace[workspaceId] ?? [];
    set((state) => ({
      tasksByWorkspace: {
        ...state.tasksByWorkspace,
        [workspaceId]: removeTask(state.tasksByWorkspace[workspaceId] ?? [], taskId),
      },
    }));
    try {
      await deleteKanbanTaskRequest(taskId);
    } catch (error) {
      console.error('Error eliminando tarea', error);
      set((state) => ({
        tasksByWorkspace: {
          ...state.tasksByWorkspace,
          [workspaceId]: previousTasks,
        },
      }));
      throw error;
    }
  },

  createTask: async (workspaceId, payload) => {
    const createdTask = await createTaskRequest(workspaceId, payload);
    const normalizedTask = normalizeTaskEntity(createdTask);
    set((state) => ({
      tasksByWorkspace: {
        ...state.tasksByWorkspace,
        [workspaceId]: upsertTask(state.tasksByWorkspace[workspaceId] ?? [], normalizedTask),
      },
      tasksLoadedByWorkspace: {
        ...state.tasksLoadedByWorkspace,
        [workspaceId]: true,
      },
    }));
    return normalizedTask;
  },

  updateTask: async (workspaceId, taskId, patch) => {
    const previousTasks = get().tasksByWorkspace[workspaceId] ?? [];
    const targetTask = previousTasks.find((task) => task.id === taskId);
    if (!targetTask) {
      return;
    }

    const nextWorkflowId = patch.workflow_id ?? targetTask.workflow_id;
    const optimisticWorkflow = getOptimisticWorkflowSnapshot(workspaceId, targetTask, nextWorkflowId);

    const optimisticTask: TaskEntity = {
      ...targetTask,
      ...patch,
      board_widget_id: nextWorkflowId,
      workflow: optimisticWorkflow,
      workflow_id: patch.workflow_id ?? targetTask.workflow_id,
      column_id: patch.current_state_id ?? targetTask.column_id,
      current_state_id: patch.current_state_id ?? targetTask.current_state_id,
      task_type_id: patch.task_type_id === undefined ? targetTask.task_type_id : patch.task_type_id,
      initiative_id: patch.initiative_id === undefined ? targetTask.initiative_id : patch.initiative_id,
      updated_at: new Date().toISOString(),
    };

    set((state) => ({
      tasksByWorkspace: {
        ...state.tasksByWorkspace,
        [workspaceId]: upsertTask(state.tasksByWorkspace[workspaceId] ?? [], optimisticTask),
      },
    }));
    try {
      const updatedTask = await updateTaskRequest(taskId, patch);
      const normalizedTask = normalizeTaskEntity(updatedTask);
      set((state) => ({
        tasksByWorkspace: {
          ...state.tasksByWorkspace,
          [workspaceId]: upsertTask(state.tasksByWorkspace[workspaceId] ?? [], normalizedTask),
        },
      }));
    } catch (error) {
      console.error('Error actualizando tarea global', error);
      set((state) => ({
        tasksByWorkspace: {
          ...state.tasksByWorkspace,
          [workspaceId]: previousTasks,
        },
      }));
      await get().loadWorkspaceTasks(workspaceId, true);
    }
  },
}));
