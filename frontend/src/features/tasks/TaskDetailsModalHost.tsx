import React, { useEffect, useMemo, useState } from 'react';
import type { KanbanTaskTag, TaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import type { InitiativeEntity, TaskTimeEntryEntity } from '../../types/temporal';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import { TaskDetailsModal } from './TaskDetailsModal';

const EMPTY_TASKS: TaskEntity[] = [];
const EMPTY_TAGS: KanbanTaskTag[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
const EMPTY_INITIATIVES: InitiativeEntity[] = [];
const EMPTY_TIME_ENTRIES: TaskTimeEntryEntity[] = [];

export const TaskDetailsModalHost: React.FC = () => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const openedTaskId = useWorkspaceUIStore((state) => state.openedTaskId);
  const closeTaskDetails = useWorkspaceUIStore((state) => state.closeTaskDetails);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workspaceInitiatives = useInitiativeStore((state) => activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES);
  const updateTask = useTaskStore((state) => state.updateTask);
  const loadRecentTaskTimeline = useCalendarStore((state) => state.loadRecentTaskTimeline);
  const [recentTimeEntries, setRecentTimeEntries] = useState<TaskTimeEntryEntity[]>(EMPTY_TIME_ENTRIES);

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

  useEffect(() => {
    if (!activeWorkspaceId || !task) {
      setRecentTimeEntries(EMPTY_TIME_ENTRIES);
      return;
    }

    let cancelled = false;
    void loadRecentTaskTimeline(activeWorkspaceId, task.id)
      .then((entries) => {
        if (!cancelled) {
          setRecentTimeEntries(entries);
        }
      })
      .catch((error) => {
        console.error('Error cargando timeline reciente', error);
        if (!cancelled) {
          setRecentTimeEntries(EMPTY_TIME_ENTRIES);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeWorkspaceId, loadRecentTaskTimeline, task]);

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <TaskDetailsModal
      isOpen={task !== null}
      task={task}
      availableTaskTypes={workspaceTaskTypes}
      availableWorkflows={workspaceWorkflows}
      availableInitiatives={workspaceInitiatives}
      recentTimeEntries={recentTimeEntries}
      availableTags={availableTags.length > 0 ? availableTags : EMPTY_TAGS}
      onClose={closeTaskDetails}
      onSave={(taskId, patch) => {
        void updateTask(activeWorkspaceId, taskId, patch);
      }}
    />
  );
};
