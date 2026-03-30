import { create } from 'zustand';
import {
  createKanbanTaskRequest,
  deleteKanbanTaskRequest,
  fetchKanbanTasks,
  moveKanbanTaskRequest,
} from '../features/KanbanWidget/kanbanApi';
import {
  applyTaskMoveLocally,
  removeKanbanTask,
  upsertKanbanTask,
} from '../features/KanbanWidget/kanbanStoreHelpers';
import { normalizeKanbanConfig } from '../features/KanbanWidget/kanbanUtils';
import { updateTaskRequest } from '../features/tasks/taskApi';
import { getResolvedBoardWorkflowId, selectTasksForBoard } from '../features/workflows/workflowDefinition';
import type { TaskEntity } from '../types/widget';
import { useTaskStore } from './useTaskStore';
import { useWorkspaceStore } from './useWorkspaceStore';

export type KanbanStore = {
  kanbanTasksByBoard: Record<string, TaskEntity[]>;
  kanbanTasksLoadingByBoard: Record<string, boolean>;
  kanbanTasksLoadedByBoard: Record<string, boolean>;
  clearKanbanCache: () => void;
  removeKanbanBoardCache: (boardId: string) => void;
  resetKanbanCachePreservingRequestVersions: () => {
    kanbanTasksByBoard: Record<string, TaskEntity[]>;
    kanbanTasksLoadingByBoard: Record<string, boolean>;
    kanbanTasksLoadedByBoard: Record<string, boolean>;
  };
  setKanbanTasksForBoard: (
    boardId: string,
    updater: (tasks: TaskEntity[]) => TaskEntity[],
  ) => void;
  loadKanbanTasks: (boardId: string, force?: boolean) => Promise<void>;
  createKanbanTask: (boardId: string, columnId: string, taskTypeId?: string | null) => Promise<void>;
  updateKanbanTask: (
    taskId: string,
    boardId: string,
    patch: {
      title?: string;
      description?: string;
      completed?: boolean;
      due_date?: string | null;
      tags?: TaskEntity['tags'];
      current_state_id?: string;
      task_type_id?: string | null;
      estimate_minutes?: number | null;
      tracked_minutes?: number;
    },
  ) => Promise<void>;
  moveKanbanTask: (
    taskId: string,
    boardId: string,
    targetColumnId: string,
    targetIndex: number,
  ) => Promise<void>;
  deleteKanbanTask: (taskId: string, boardId: string) => Promise<void>;
};

const kanbanRequestVersionByBoard = new Map<string, number>();

const getCanonicalBoardTasks = (boardId: string): TaskEntity[] => {
  const workspaces = useWorkspaceStore.getState().workspaces;

  for (const workspace of workspaces) {
    const board = workspace.widgets.find((widget) => widget.id === boardId);
    if (!board || board.type !== 'kanban') {
      continue;
    }

    const boardConfig = normalizeKanbanConfig(board.config);
    const workflowId = getResolvedBoardWorkflowId(board.id, boardConfig);
    const workspaceTasks = useTaskStore.getState().tasksByWorkspace[workspace.id] ?? [];
    return selectTasksForBoard(workspaceTasks, workflowId, boardConfig.taskTypeIds);
  }

  return [];
};

export const useKanbanStore = create<KanbanStore>()((set, get) => {
  const setKanbanTasksForBoard = (
    boardId: string,
    updater: (tasks: TaskEntity[]) => TaskEntity[],
  ) => {
    set((state) => ({
      kanbanTasksByBoard: {
        ...state.kanbanTasksByBoard,
        [boardId]: updater(state.kanbanTasksByBoard[boardId] ?? []),
      },
    }));
  };

  return {
    kanbanTasksByBoard: {},
    kanbanTasksLoadingByBoard: {},
    kanbanTasksLoadedByBoard: {},

    clearKanbanCache: () => {
      kanbanRequestVersionByBoard.clear();
      set({
        kanbanTasksByBoard: {},
        kanbanTasksLoadingByBoard: {},
        kanbanTasksLoadedByBoard: {},
      });
    },

    removeKanbanBoardCache: (boardId: string) => {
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
    },

    resetKanbanCachePreservingRequestVersions: () => {
      kanbanRequestVersionByBoard.clear();
      const nextState = {
        kanbanTasksByBoard: {},
        kanbanTasksLoadingByBoard: {},
        kanbanTasksLoadedByBoard: {},
      };
      set(nextState);
      return nextState;
    },

    setKanbanTasksForBoard,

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

    createKanbanTask: async (boardId: string, columnId: string, taskTypeId = null) => {
      try {
        const task = await createKanbanTaskRequest(boardId, {
          column_id: columnId,
          title: 'Nueva tarea',
          description: '',
          task_type_id: taskTypeId,
        });
        setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, task));
        useTaskStore.getState().upsertTaskInWorkspace(task.workspace_id, task);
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

    updateKanbanTask: async (taskId, boardId, patch) => {
      const previousTasks = get().kanbanTasksByBoard[boardId] ?? getCanonicalBoardTasks(boardId);
      const targetTask = previousTasks.find((task) => task.id === taskId);
      if (!targetTask) {
        return;
      }

      const nextStateId = patch.current_state_id ?? targetTask.current_state_id;
      const isStateChange = nextStateId !== targetTask.current_state_id;
      const metadataPatch = {
        title: patch.title,
        description: patch.description,
        completed: patch.completed,
        due_date: patch.due_date,
        tags: patch.tags,
        task_type_id: patch.task_type_id,
        estimate_minutes: patch.estimate_minutes,
        tracked_minutes: patch.tracked_minutes,
      };
      const hasMetadataChanges = Object.values(metadataPatch).some((value) => value !== undefined);

      const optimisticTask: TaskEntity = {
        ...targetTask,
        ...patch,
        column_id: nextStateId,
        current_state_id: nextStateId,
        task_type_id: patch.task_type_id === undefined ? targetTask.task_type_id : patch.task_type_id,
        updated_at: new Date().toISOString(),
      };

      setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, optimisticTask));
      useTaskStore.getState().upsertTaskInWorkspace(targetTask.workspace_id, optimisticTask);

      try {
        let serverTask: TaskEntity = optimisticTask;

        if (isStateChange) {
          const targetIndex = previousTasks.filter((task) => task.id !== taskId && task.column_id === nextStateId).length;
          const movedTask = await moveKanbanTaskRequest(taskId, {
            target_column_id: nextStateId,
            target_index: targetIndex,
          });
          serverTask = {
            ...movedTask,
            column_id: movedTask.current_state_id,
          };
        }

        if (hasMetadataChanges) {
          const updatedTask = await updateTaskRequest(taskId, metadataPatch);
          serverTask = {
            ...updatedTask,
            column_id: updatedTask.current_state_id,
          };
        }

        setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, serverTask));
        useTaskStore.getState().upsertTaskInWorkspace(serverTask.workspace_id, serverTask);
      } catch (error) {
        console.error('Error actualizando tarea kanban', error);
        set((state) => ({
          kanbanTasksByBoard: {
            ...state.kanbanTasksByBoard,
            [boardId]: previousTasks,
          },
        }));
        await useTaskStore.getState().loadWorkspaceTasks(targetTask.workspace_id, true);
      }
    },

    moveKanbanTask: async (taskId, boardId, targetColumnId, targetIndex) => {
      const previousTasks = get().kanbanTasksByBoard[boardId] ?? getCanonicalBoardTasks(boardId);
      const optimisticTasks = applyTaskMoveLocally(previousTasks, taskId, targetColumnId, targetIndex);

      set((state) => ({
        kanbanTasksByBoard: {
          ...state.kanbanTasksByBoard,
          [boardId]: optimisticTasks,
        },
      }));
      const movedTask = optimisticTasks.find((task) => task.id === taskId);
      if (movedTask) {
        useTaskStore.getState().upsertTaskInWorkspace(movedTask.workspace_id, movedTask);
      }

      try {
        const updatedTask = await moveKanbanTaskRequest(taskId, {
          target_column_id: targetColumnId,
          target_index: targetIndex,
        });
        setKanbanTasksForBoard(boardId, (tasks) => upsertKanbanTask(tasks, updatedTask));
        useTaskStore.getState().upsertTaskInWorkspace(updatedTask.workspace_id, updatedTask);
      } catch (error) {
        console.error('Error moviendo tarea kanban', error);
        set((state) => ({
          kanbanTasksByBoard: {
            ...state.kanbanTasksByBoard,
            [boardId]: previousTasks,
          },
        }));
        const previousTask = previousTasks.find((task) => task.id === taskId);
        if (previousTask) {
          await useTaskStore.getState().loadWorkspaceTasks(previousTask.workspace_id, true);
        }
        await get().loadKanbanTasks(boardId, true);
      }
    },

    deleteKanbanTask: async (taskId, boardId) => {
      const previousTasks = get().kanbanTasksByBoard[boardId] ?? getCanonicalBoardTasks(boardId);
      const targetTask = previousTasks.find((task) => task.id === taskId);
      setKanbanTasksForBoard(boardId, (tasks) => removeKanbanTask(tasks, taskId));
      if (targetTask) {
        useTaskStore.getState().removeTaskFromWorkspace(targetTask.workspace_id, taskId);
      }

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
        if (targetTask) {
          await useTaskStore.getState().loadWorkspaceTasks(targetTask.workspace_id, true);
        }
      }
    },
  };
});
