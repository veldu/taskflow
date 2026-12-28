import { BASE_API } from '../../lib/apiClient';
import type { KanbanTaskEntity } from '../../types/widget';

export const createKanbanTaskRequest = async (
  boardId: string,
  payload: {
    column_id: string;
    title: string;
    description?: string;
    due_date?: string | null;
    tags?: KanbanTaskEntity['tags'];
    task_type_id?: string | null;
  },
): Promise<KanbanTaskEntity> => {
  const response = await fetch(`${BASE_API}/kanban/${boardId}/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Error creando tarea kanban: ${response.status}`);
  }

  return response.json();
};

export const moveKanbanTaskRequest = async (
  taskId: string,
  payload: { target_column_id: string; target_index: number },
): Promise<KanbanTaskEntity> => {
  const response = await fetch(`${BASE_API}/kanban/tasks/${taskId}/move`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Error moviendo tarea kanban: ${response.status}`);
  }

  return response.json();
};

export const deleteKanbanTaskRequest = async (taskId: string): Promise<void> => {
  const response = await fetch(`${BASE_API}/kanban/tasks/${taskId}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(`Error borrando tarea kanban: ${response.status}`);
  }
};
