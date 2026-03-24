import { apiRequest } from '../../lib/apiClient';
import type { KanbanTaskEntity } from '../../types/widget';

type WorkspaceTaskListResponse = {
  tasks: KanbanTaskEntity[];
};

export const fetchWorkspaceTasks = async (workspaceId: string): Promise<KanbanTaskEntity[]> =>
  (await apiRequest<WorkspaceTaskListResponse>(`/tasks/workspaces/${workspaceId}`)).tasks;

export const fetchTaskRequest = async (taskId: string): Promise<KanbanTaskEntity> =>
  apiRequest<KanbanTaskEntity>(`/tasks/${taskId}`);

export const updateTaskRequest = async (
  taskId: string,
  payload: {
    title?: string;
    description?: string;
    completed?: boolean;
    due_date?: string | null;
    tags?: KanbanTaskEntity['tags'];
    current_state_id?: string;
  },
): Promise<KanbanTaskEntity> =>
  apiRequest<KanbanTaskEntity>(`/tasks/${taskId}`, {
    method: 'PATCH',
    body: payload,
  });
