import { apiRequest } from '../../lib/apiClient';
import type { TaskTypeEntity } from '../../types/taskType';

type TaskTypeListResponse = {
  task_types: TaskTypeEntity[];
};

export const fetchWorkspaceTaskTypes = async (workspaceId: string): Promise<TaskTypeEntity[]> =>
  (await apiRequest<TaskTypeListResponse>(`/task-types/workspaces/${workspaceId}`)).task_types;

export const createTaskTypeRequest = async (
  workspaceId: string,
  payload: {
    name: string;
    icon: string;
    color: string;
    default_workflow_id?: string | null;
  },
): Promise<TaskTypeEntity> =>
  apiRequest<TaskTypeEntity>(`/task-types/workspaces/${workspaceId}`, {
    method: 'POST',
    body: payload,
  });

export const updateTaskTypeRequest = async (
  taskTypeId: string,
  payload: {
    name?: string;
    icon?: string;
    color?: string;
    default_workflow_id?: string | null;
  },
): Promise<TaskTypeEntity> =>
  apiRequest<TaskTypeEntity>(`/task-types/${taskTypeId}`, {
    method: 'PATCH',
    body: payload,
  });

export const deleteTaskTypeRequest = async (taskTypeId: string): Promise<void> =>
  apiRequest<void>(`/task-types/${taskTypeId}`, {
    method: 'DELETE',
  });
