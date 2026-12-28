import type { WidgetType } from '../types/widget';
import type { Workspace } from '../types/workspace';
import { flushPendingWidgetSaves } from '../store/workspaceWidgetPersistence';
import { apiRequest } from './apiClient';

export interface WorkspaceTemplate {
  id: string;
  name: string;
  description: string;
  widget_types: WidgetType[];
}

export const fetchWorkspaceTemplates = () => apiRequest<WorkspaceTemplate[]>('/workspace-templates/');

export const createWorkspaceFromTemplate = (templateId: string) =>
  apiRequest<Workspace>(`/workspace-templates/${templateId}/workspaces`, { method: 'POST' });

const getExportFileName = (name: string) => {
  const safeName = name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return `${safeName || 'workspace'}.taskflow.json`;
};

export const downloadWorkspace = async (workspace: Pick<Workspace, 'id' | 'name'>) => {
  await flushPendingWidgetSaves();
  const exported = await apiRequest<unknown>(`/workspaces/${workspace.id}/export`);
  const url = URL.createObjectURL(new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = getExportFileName(workspace.name);
  link.click();
  // El navegador lee el blob después del clic.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const importWorkspaceFile = async (file: File) => {
  let payload: unknown;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not a TaskFlow workspace.');
  }
  return apiRequest<Workspace>('/workspaces/import', { method: 'POST', body: payload });
};
