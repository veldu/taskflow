import { apiRequest } from '../../lib/apiClient';
import type { WorkflowEntity, WorkflowStateCategory } from '../../types/workflow';

type WorkflowListResponse = {
  workflows: WorkflowEntity[];
};

export const fetchWorkspaceWorkflows = async (workspaceId: string): Promise<WorkflowEntity[]> =>
  (await apiRequest<WorkflowListResponse>(`/workflows/workspaces/${workspaceId}`)).workflows;

export const fetchWorkflowRequest = async (workflowId: string): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/${workflowId}`);

export const createWorkflowRequest = async (
  workspaceId: string,
  payload: {
    name: string;
  },
): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/workspaces/${workspaceId}`, {
    method: 'POST',
    body: payload,
  });

export const updateWorkflowRequest = async (
  workflowId: string,
  payload: {
    name?: string;
  },
): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/${workflowId}`, {
    method: 'PATCH',
    body: payload,
  });

export const deleteWorkflowRequest = async (workflowId: string): Promise<void> =>
  apiRequest<void>(`/workflows/${workflowId}`, {
    method: 'DELETE',
  });

export const createWorkflowStateRequest = async (
  workflowId: string,
  payload: {
    id?: string;
    name: string;
    color?: string;
    position?: number;
    category?: WorkflowStateCategory;
  },
): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/${workflowId}/states`, {
    method: 'POST',
    body: payload,
  });

export const updateWorkflowStateRequest = async (
  stateId: string,
  payload: {
    name?: string;
    color?: string;
    position?: number;
    category?: WorkflowStateCategory;
  },
): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/states/${stateId}`, {
    method: 'PATCH',
    body: payload,
  });

export const deleteWorkflowStateRequest = async (stateId: string): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/states/${stateId}`, {
    method: 'DELETE',
  });

export const createWorkflowTransitionRequest = async (
  workflowId: string,
  payload: {
    from_state_id: string;
    to_state_id: string;
  },
): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/${workflowId}/transitions`, {
    method: 'POST',
    body: payload,
  });

export const updateWorkflowTransitionRequest = async (
  transitionId: string,
  payload: {
    from_state_id?: string;
    to_state_id?: string;
  },
): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/transitions/${transitionId}`, {
    method: 'PATCH',
    body: payload,
  });

export const deleteWorkflowTransitionRequest = async (transitionId: string): Promise<WorkflowEntity> =>
  apiRequest<WorkflowEntity>(`/workflows/transitions/${transitionId}`, {
    method: 'DELETE',
  });
