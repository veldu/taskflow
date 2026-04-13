import { create } from 'zustand';
import {
  createWorkflowRequest,
  createWorkflowStateRequest,
  createWorkflowTransitionRequest,
  deleteWorkflowRequest,
  deleteWorkflowStateRequest,
  deleteWorkflowTransitionRequest,
  fetchWorkflowRequest,
  fetchWorkspaceWorkflows,
  updateWorkflowRequest,
  updateWorkflowStateRequest,
  updateWorkflowTransitionRequest,
} from '../features/workflows/workflowApi';
import { APIError } from '../lib/apiClient';
import type { WorkflowEntity, WorkflowStateCategory } from '../types/workflow';

const upsertWorkflow = (workflows: WorkflowEntity[], nextWorkflow: WorkflowEntity): WorkflowEntity[] => {
  const filtered = workflows.filter((workflow) => workflow.id !== nextWorkflow.id);
  filtered.push(nextWorkflow);
  return filtered.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
};

type WorkflowStore = {
  workflowsByWorkspace: Record<string, WorkflowEntity[]>;
  workflowsLoadingByWorkspace: Record<string, boolean>;
  workflowsLoadedByWorkspace: Record<string, boolean>;
  clearWorkflowCache: () => void;
  removeWorkspaceWorkflowCache: (workspaceId: string) => void;
  loadWorkspaceWorkflows: (workspaceId: string, force?: boolean) => Promise<void>;
  syncWorkflowInWorkspace: (workspaceId: string, workflowId: string) => Promise<void>;
  upsertWorkflowInWorkspace: (workspaceId: string, workflow: WorkflowEntity) => void;
  removeWorkflowFromWorkspace: (workspaceId: string, workflowId: string) => void;
  createWorkflow: (workspaceId: string, name: string) => Promise<WorkflowEntity>;
  updateWorkflow: (workspaceId: string, workflowId: string, patch: { name?: string }) => Promise<WorkflowEntity>;
  deleteWorkflow: (workspaceId: string, workflowId: string) => Promise<void>;
  createWorkflowState: (
    workspaceId: string,
    workflowId: string,
    payload: {
      id?: string;
      name: string;
      color?: string;
      position?: number;
      category?: WorkflowStateCategory;
    },
  ) => Promise<WorkflowEntity>;
  updateWorkflowState: (
    workspaceId: string,
    stateId: string,
    payload: {
      name?: string;
      color?: string;
      position?: number;
      category?: WorkflowStateCategory;
    },
  ) => Promise<WorkflowEntity>;
  deleteWorkflowState: (workspaceId: string, stateId: string) => Promise<WorkflowEntity>;
  createWorkflowTransition: (
    workspaceId: string,
    workflowId: string,
    payload: {
      from_state_id: string;
      to_state_id: string;
    },
  ) => Promise<WorkflowEntity>;
  updateWorkflowTransition: (
    workspaceId: string,
    transitionId: string,
    payload: {
      from_state_id?: string;
      to_state_id?: string;
    },
  ) => Promise<WorkflowEntity>;
  deleteWorkflowTransition: (workspaceId: string, transitionId: string) => Promise<WorkflowEntity>;
};

const requestVersionByWorkspace = new Map<string, number>();

const beginWorkspaceRequest = (workspaceId: string): number => {
  const requestVersion = (requestVersionByWorkspace.get(workspaceId) ?? 0) + 1;
  requestVersionByWorkspace.set(workspaceId, requestVersion);
  return requestVersion;
};

export const useWorkflowStore = create<WorkflowStore>()((set, get) => ({
  workflowsByWorkspace: {},
  workflowsLoadingByWorkspace: {},
  workflowsLoadedByWorkspace: {},

  clearWorkflowCache: () => {
    requestVersionByWorkspace.clear();
    set({
      workflowsByWorkspace: {},
      workflowsLoadingByWorkspace: {},
      workflowsLoadedByWorkspace: {},
    });
  },

  removeWorkspaceWorkflowCache: (workspaceId) => {
    requestVersionByWorkspace.delete(workspaceId);
    set((state) => ({
      workflowsByWorkspace: Object.fromEntries(
        Object.entries(state.workflowsByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      workflowsLoadingByWorkspace: Object.fromEntries(
        Object.entries(state.workflowsLoadingByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
      workflowsLoadedByWorkspace: Object.fromEntries(
        Object.entries(state.workflowsLoadedByWorkspace).filter(([currentWorkspaceId]) => currentWorkspaceId !== workspaceId),
      ),
    }));
  },

  loadWorkspaceWorkflows: async (workspaceId, force = false) => {
    if (!force && get().workflowsLoadedByWorkspace[workspaceId]) {
      return;
    }

    const requestVersion = beginWorkspaceRequest(workspaceId);

    set((state) => ({
      workflowsLoadingByWorkspace: {
        ...state.workflowsLoadingByWorkspace,
        [workspaceId]: true,
      },
    }));

    try {
      const workflows = await fetchWorkspaceWorkflows(workspaceId);
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }

      set((state) => ({
        workflowsByWorkspace: {
          ...state.workflowsByWorkspace,
          [workspaceId]: workflows,
        },
        workflowsLoadingByWorkspace: {
          ...state.workflowsLoadingByWorkspace,
          [workspaceId]: false,
        },
        workflowsLoadedByWorkspace: {
          ...state.workflowsLoadedByWorkspace,
          [workspaceId]: true,
        },
      }));
    } catch (error) {
      console.error('Error cargando workflows del workspace', error);
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }
      set((state) => ({
        workflowsLoadingByWorkspace: {
          ...state.workflowsLoadingByWorkspace,
          [workspaceId]: false,
        },
      }));
    }
  },

  syncWorkflowInWorkspace: async (workspaceId, workflowId) => {
    const requestVersion = beginWorkspaceRequest(workspaceId);

    try {
      const workflow = await fetchWorkflowRequest(workflowId);
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }

      set((state) => ({
        workflowsByWorkspace: {
          ...state.workflowsByWorkspace,
          [workspaceId]: upsertWorkflow(state.workflowsByWorkspace[workspaceId] ?? [], workflow),
        },
        workflowsLoadedByWorkspace: {
          ...state.workflowsLoadedByWorkspace,
          [workspaceId]: true,
        },
      }));
    } catch (error) {
      if (requestVersionByWorkspace.get(workspaceId) !== requestVersion) {
        return;
      }

      if (error instanceof APIError && error.status === 404) {
        get().removeWorkflowFromWorkspace(workspaceId, workflowId);
        return;
      }

      console.error('Error sincronizando workflow del workspace', error);
    }
  },

  upsertWorkflowInWorkspace: (workspaceId, workflow) => {
    set((state) => ({
      workflowsByWorkspace: {
        ...state.workflowsByWorkspace,
        [workspaceId]: upsertWorkflow(state.workflowsByWorkspace[workspaceId] ?? [], workflow),
      },
      workflowsLoadedByWorkspace: {
        ...state.workflowsLoadedByWorkspace,
        [workspaceId]: true,
      },
    }));
  },

  removeWorkflowFromWorkspace: (workspaceId, workflowId) => {
    beginWorkspaceRequest(workspaceId);
    set((state) => ({
      workflowsByWorkspace: {
        ...state.workflowsByWorkspace,
        [workspaceId]: (state.workflowsByWorkspace[workspaceId] ?? []).filter((workflow) => workflow.id !== workflowId),
      },
    }));
  },

  createWorkflow: async (workspaceId, name) => {
    const workflow = await createWorkflowRequest(workspaceId, { name });
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  updateWorkflow: async (workspaceId, workflowId, patch) => {
    const workflow = await updateWorkflowRequest(workflowId, patch);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  deleteWorkflow: async (workspaceId, workflowId) => {
    await deleteWorkflowRequest(workflowId);
    get().removeWorkflowFromWorkspace(workspaceId, workflowId);
  },

  createWorkflowState: async (workspaceId, workflowId, payload) => {
    const workflow = await createWorkflowStateRequest(workflowId, payload);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  updateWorkflowState: async (workspaceId, stateId, payload) => {
    const workflow = await updateWorkflowStateRequest(stateId, payload);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  deleteWorkflowState: async (workspaceId, stateId) => {
    const workflow = await deleteWorkflowStateRequest(stateId);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  createWorkflowTransition: async (workspaceId, workflowId, payload) => {
    const workflow = await createWorkflowTransitionRequest(workflowId, payload);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  updateWorkflowTransition: async (workspaceId, transitionId, payload) => {
    const workflow = await updateWorkflowTransitionRequest(transitionId, payload);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },

  deleteWorkflowTransition: async (workspaceId, transitionId) => {
    const workflow = await deleteWorkflowTransitionRequest(transitionId);
    get().upsertWorkflowInWorkspace(workspaceId, workflow);
    return workflow;
  },
}));
