import React from 'react';
import { TaskTypeModal } from './TaskTypeModal';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';

const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];

export const TaskTypeModalHost: React.FC = () => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const taskTypeModalState = useWorkspaceUIStore((state) => state.taskTypeModalState);
  const closeTaskTypeModal = useWorkspaceUIStore((state) => state.closeTaskTypeModal);
  const setPendingTaskTypeSelection = useWorkspaceUIStore((state) => state.setPendingTaskTypeSelection);

  const workspaceTaskTypes = useTaskTypeStore((state) =>
    activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES,
  );
  const workspaceWorkflows = useWorkflowStore((state) =>
    activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS,
  );

  if (!activeWorkspaceId || !taskTypeModalState) {
    return null;
  }

  return (
    <TaskTypeModal
      isOpen
      workspaceId={activeWorkspaceId}
      taskTypes={workspaceTaskTypes}
      workflows={workspaceWorkflows}
      onClose={closeTaskTypeModal}
      onCreated={(taskTypeId) => {
        if (taskTypeModalState.sourceTaskId || taskTypeModalState.forTaskDraft) {
          setPendingTaskTypeSelection({
            taskTypeId,
            taskId: taskTypeModalState.sourceTaskId,
            forTaskDraft: taskTypeModalState.forTaskDraft,
          });
        }
      }}
    />
  );
};
