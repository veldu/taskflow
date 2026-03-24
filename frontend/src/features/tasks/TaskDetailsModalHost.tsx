import React, { useEffect, useMemo } from 'react';
import type { KanbanTaskTag, TaskEntity } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useKanbanStore } from '../../store/useKanbanStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { TaskDetailsModal } from './TaskDetailsModal';

const EMPTY_TASKS: TaskEntity[] = [];
const EMPTY_TAGS: KanbanTaskTag[] = [];

export const TaskDetailsModalHost: React.FC = () => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const openedTaskId = useWorkspaceUIStore((state) => state.openedTaskId);
  const closeTaskDetails = useWorkspaceUIStore((state) => state.closeTaskDetails);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const updateTask = useTaskStore((state) => state.updateTask);
  const updateKanbanTask = useKanbanStore((state) => state.updateKanbanTask);

  const task = useMemo(
    () => (openedTaskId ? workspaceTasks.find((item) => item.id === openedTaskId) ?? null : null),
    [openedTaskId, workspaceTasks],
  );
  const availableTags = useMemo(
    () => {
      const merged = new Map<string, KanbanTaskTag>();
      for (const candidate of workspaceTasks.flatMap((item) => item.tags)) {
        const key = candidate.label.trim().toLowerCase();
        if (!key || merged.has(key)) {
          continue;
        }
        merged.set(key, candidate);
      }
      return [...merged.values()];
    },
    [workspaceTasks],
  );

  useEffect(() => {
    if (openedTaskId && !task) {
      closeTaskDetails();
    }
  }, [closeTaskDetails, openedTaskId, task]);

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <TaskDetailsModal
      isOpen={task !== null}
      task={task}
      availableTags={availableTags.length > 0 ? availableTags : EMPTY_TAGS}
      onClose={closeTaskDetails}
      onSave={(taskId, patch) => {
        const targetTask = workspaceTasks.find((item) => item.id === taskId);
        if (!targetTask) {
          return;
        }

        if (targetTask.board_widget_id) {
          void updateKanbanTask(taskId, targetTask.board_widget_id, patch);
          return;
        }

        void updateTask(activeWorkspaceId, taskId, patch);
      }}
    />
  );
};
