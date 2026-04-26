import { create } from 'zustand';
import {
  createKanbanTaskRequest,
  deleteKanbanTaskRequest,
  moveKanbanTaskRequest,
} from '../features/KanbanWidget/kanbanApi';
import { applyTaskMoveLocally } from '../features/KanbanWidget/kanbanStoreHelpers';
import { normalizeKanbanConfig } from '../features/KanbanWidget/kanbanUtils';
import { updateTaskRequest } from '../features/tasks/taskApi';
import { getResolvedBoardWorkflowId, selectTasksForBoard } from '../features/workflows/workflowDefinition';
import type { TaskEntity } from '../types/widget';
import { useTaskStore } from './useTaskStore';
import { useWorkspaceStore } from './useWorkspaceStore';

export type KanbanStore = {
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

type BoardContext = {
  workspaceId: string;
  tasks: TaskEntity[];
};

const getBoardContext = (boardId: string): BoardContext | null => {
  const workspaces = useWorkspaceStore.getState().workspaces;

  for (const workspace of workspaces) {
    const board = workspace.widgets.find((widget) => widget.id === boardId);
    if (!board || board.type !== 'kanban') {
      continue;
    }

    const boardConfig = normalizeKanbanConfig(board.config);
    const workflowId = getResolvedBoardWorkflowId(board.id, boardConfig);
    const workspaceTasks = useTaskStore.getState().tasksByWorkspace[workspace.id] ?? [];
    return {
      workspaceId: workspace.id,
      tasks: selectTasksForBoard(workspaceTasks, workflowId, boardConfig.taskTypeIds),
    };
  }

  return null;
};

export const useKanbanStore = create<KanbanStore>()(() => ({
  createKanbanTask: async (boardId, columnId, taskTypeId = null) => {
    try {
      const task = await createKanbanTaskRequest(boardId, {
        column_id: columnId,
        title: 'Untitled Task',
        description: '',
        task_type_id: taskTypeId,
      });
      useTaskStore.getState().upsertTaskInWorkspace(task.workspace_id, task);
    } catch (error) {
      console.error('Error creando tarea kanban', error);
    }
  },

  updateKanbanTask: async (taskId, boardId, patch) => {
    const boardContext = getBoardContext(boardId);
    const targetTask = boardContext?.tasks.find((task) => task.id === taskId);
    if (!boardContext || !targetTask) {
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

    useTaskStore.getState().upsertTaskInWorkspace(boardContext.workspaceId, optimisticTask);

    try {
      let serverTask: TaskEntity = optimisticTask;

      if (isStateChange) {
        const targetIndex = boardContext.tasks.filter((task) => task.id !== taskId && task.column_id === nextStateId).length;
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

      useTaskStore.getState().upsertTaskInWorkspace(boardContext.workspaceId, serverTask);
    } catch (error) {
      console.error('Error actualizando tarea kanban', error);
      await useTaskStore.getState().loadWorkspaceTasks(boardContext.workspaceId, true);
    }
  },

  moveKanbanTask: async (taskId, boardId, targetColumnId, targetIndex) => {
    const boardContext = getBoardContext(boardId);
    if (!boardContext) {
      return;
    }

    const optimisticTasks = applyTaskMoveLocally(boardContext.tasks, taskId, targetColumnId, targetIndex);
    const movedTask = optimisticTasks.find((task) => task.id === taskId);
    if (!movedTask) {
      return;
    }

    useTaskStore.getState().upsertTaskInWorkspace(boardContext.workspaceId, movedTask);

    try {
      const updatedTask = await moveKanbanTaskRequest(taskId, {
        target_column_id: targetColumnId,
        target_index: targetIndex,
      });
      useTaskStore.getState().upsertTaskInWorkspace(boardContext.workspaceId, updatedTask);
    } catch (error) {
      console.error('Error moviendo tarea kanban', error);
      await useTaskStore.getState().loadWorkspaceTasks(boardContext.workspaceId, true);
    }
  },

  deleteKanbanTask: async (taskId, boardId) => {
    const boardContext = getBoardContext(boardId);
    if (!boardContext) {
      return;
    }

    const targetTask = boardContext.tasks.find((task) => task.id === taskId);
    if (!targetTask) {
      return;
    }

    useTaskStore.getState().removeTaskFromWorkspace(boardContext.workspaceId, taskId);

    try {
      await deleteKanbanTaskRequest(taskId);
    } catch (error) {
      console.error('Error borrando tarea kanban', error);
      await useTaskStore.getState().loadWorkspaceTasks(boardContext.workspaceId, true);
    }
  },
}));
