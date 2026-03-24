import { apiRequest } from '../../lib/apiClient';
import type { TaskEntity } from '../../types/widget';

type WorkspaceTaskListResponse = {
  tasks: TaskEntity[];
};

export const fetchWorkspaceTasks = async (workspaceId: string): Promise<TaskEntity[]> =>
  (await apiRequest<WorkspaceTaskListResponse>(`/tasks/workspaces/${workspaceId}`)).tasks;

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
    current_state_id?: string;
    estimate_minutes?: number | null;
    tracked_minutes?: number;
  },
): Promise<TaskEntity> =>
  apiRequest<TaskEntity>(`/tasks/${taskId}`, {
    method: 'PATCH',
    body: payload,
  });
