import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import type {
  WorkspaceCreationBuildResponse,
  WorkspaceCreationSession,
  WorkspaceCreationSessionEnvelope,
} from '../types/workspaceCreation';

type WorkspaceCreationStore = {
  session: WorkspaceCreationSession | null;
  isLoadingSession: boolean;
  isSendingMessage: boolean;
  isBuildingWorkspace: boolean;
  error: string | null;
  ensureSession: () => Promise<WorkspaceCreationSession | null>;
  sendMessage: (content: string) => Promise<WorkspaceCreationSession | null>;
  discardSession: () => Promise<WorkspaceCreationSession | null>;
  buildWorkspace: () => Promise<WorkspaceCreationBuildResponse | null>;
  clearError: () => void;
};

export const useWorkspaceCreationStore = create<WorkspaceCreationStore>()((set, get) => ({
  session: null,
  isLoadingSession: false,
  isSendingMessage: false,
  isBuildingWorkspace: false,
  error: null,

  ensureSession: async () => {
    set({ isLoadingSession: true, error: null });
    try {
      const data = await apiRequest<WorkspaceCreationSessionEnvelope>('/workspace_creation/sessions', {
        method: 'POST',
      });

      set({
        session: data.session,
        isLoadingSession: false,
        error: data.status === 'error' ? data.error_message ?? 'Could not open the AI creation session.' : null,
      });
      return data.session;
    } catch (error) {
      console.error(error);
      set({
        isLoadingSession: false,
        error: 'Could not open the AI creation session.',
      });
      return null;
    }
  },

  sendMessage: async (content: string) => {
    const session = get().session;
    if (!session) {
      return null;
    }

    set({ isSendingMessage: true, error: null });
    try {
      const data = await apiRequest<WorkspaceCreationSessionEnvelope>(
        `/workspace_creation/sessions/${session.id}/messages`,
        {
          method: 'POST',
          body: { content },
        },
      );

      set({
        session: data.session,
        isSendingMessage: false,
        error: data.status === 'error' ? data.error_message ?? 'The AI message could not be processed.' : null,
      });
      return data.session;
    } catch (error) {
      console.error(error);
      set({
        isSendingMessage: false,
        error: 'The AI message could not be processed.',
      });
      return null;
    }
  },

  discardSession: async () => {
    const session = get().session;
    if (!session) {
      return get().ensureSession();
    }

    set({ isLoadingSession: true, error: null });
    try {
      await apiRequest<WorkspaceCreationSessionEnvelope>(
        `/workspace_creation/sessions/${session.id}`,
        { method: 'DELETE' },
      );
      set({ session: null, isLoadingSession: false });
      return await get().ensureSession();
    } catch (error) {
      console.error(error);
      set({
        isLoadingSession: false,
        error: 'The current AI draft could not be reset.',
      });
      return null;
    }
  },

  buildWorkspace: async () => {
    const session = get().session;
    if (!session) {
      return null;
    }

    set({ isBuildingWorkspace: true, error: null });
    try {
      const data = await apiRequest<WorkspaceCreationBuildResponse>(
        `/workspace_creation/sessions/${session.id}/build`,
        { method: 'POST' },
      );
      set({
        session: data.session,
        isBuildingWorkspace: false,
        error: data.status === 'failed' ? data.error_message ?? 'The workspace could not be built.' : null,
      });
      return data;
    } catch (error) {
      console.error(error);
      set({
        isBuildingWorkspace: false,
        error: 'The workspace could not be built.',
      });
      return null;
    }
  },

  clearError: () => set({ error: null }),
}));
