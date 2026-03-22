import { create } from 'zustand';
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
import type { KanbanTaskEntity } from '../types/widget';

export type KanbanStore = {
  kanbanTasksByBoard: Record<string, KanbanTaskEntity[]>;
  kanbanTasksLoadingByBoard: Record<string, boolean>;
  kanbanTasksLoadedByBoard: Record<string, boolean>;
  clearKanbanCache: () => void;
  removeKanbanBoardCache: (boardId: string) => void;
  resetKanbanCachePreservingRequestVersions: () => {
    kanbanTasksByBoard: Record<string, KanbanTaskEntity[]>;
    kanbanTasksLoadingByBoard: Record<string, boolean>;
    kanbanTasksLoadedByBoard: Record<string, boolean>;
  };
  setKanbanTasksForBoard: (
    boardId: string,
    updater: (tasks: KanbanTaskEntity[]) => KanbanTaskEntity[],
  ) => void;
  loadKanbanTasks: (boardId: string, force?: boolean) => Promise<void>;
  createKanbanTask: (boardId: string, columnId: string) => Promise<void>;
  updateKanbanTask: (
    taskId: string,
    boardId: string,
    patch: {
      title?: string;
      description?: string;
      due_date?: string | null;
      tags?: KanbanTaskEntity['tags'];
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

export const useKanbanStore = create<KanbanStore>()((set, get) => {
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

    updateKanbanTask: async (taskId, boardId, patch) => {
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

    moveKanbanTask: async (taskId, boardId, targetColumnId, targetIndex) => {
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

    deleteKanbanTask: async (taskId, boardId) => {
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
  };
});
