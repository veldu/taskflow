import { apiRequest } from '../../lib/apiClient';
import type { KanbanTaskTag } from '../../types/widget';

type WorkspaceTagListResponse = {
  tags: KanbanTaskTag[];
};

export const fetchWorkspaceTags = async (workspaceId: string): Promise<KanbanTaskTag[]> =>
  (await apiRequest<WorkspaceTagListResponse>(`/tags/workspaces/${workspaceId}/tags`)).tags;

export const createWorkspaceTagRequest = async (
  workspaceId: string,
  tag: KanbanTaskTag,
): Promise<KanbanTaskTag> =>
  apiRequest<KanbanTaskTag>(`/tags/workspaces/${workspaceId}/tags`, {
    method: 'POST',
    body: { id: tag.id, label: tag.label, color: tag.color },
  });

export const deleteWorkspaceTagRequest = async (
  workspaceId: string,
  tagId: string,
): Promise<void> =>
  apiRequest<void>(`/tags/workspaces/${workspaceId}/tags/${tagId}`, {
    method: 'DELETE',
  });
