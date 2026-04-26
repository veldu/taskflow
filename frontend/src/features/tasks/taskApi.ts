import { apiRequest } from '../../lib/apiClient';
import type { TaskEntity } from '../../types/widget';

type WorkspaceTaskListResponse = {
  tasks: TaskEntity[];
};

export const fetchWorkspaceTasks = async (workspaceId: string): Promise<TaskEntity[]> =>
  (await apiRequest<WorkspaceTaskListResponse>(`/tasks/workspaces/${workspaceId}`)).tasks;

export const createTaskRequest = async (
  workspaceId: string,
  payload: {
    title: string;
    description?: string;
    due_date?: string | null;
    tags?: TaskEntity['tags'];
    workflow_id?: string | null;
    current_state_id?: string | null;
    task_type_id?: string | null;
    initiative_id?: string | null;
    estimate_minutes?: number | null;
  },
): Promise<TaskEntity> =>
  apiRequest<TaskEntity>(`/tasks/workspaces/${workspaceId}`, {
    method: 'POST',
    body: payload,
  });

export const fetchTaskRequest = async (taskId: string): Promise<TaskEntity> =>
  apiRequest<TaskEntity>(`/tasks/${taskId}`);

export const updateTaskRequest = async (
  taskId: string,
  payload: {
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
): Promise<TaskEntity> =>
  apiRequest<TaskEntity>(`/tasks/${taskId}`, {
    method: 'PATCH',
    body: payload,
  });
