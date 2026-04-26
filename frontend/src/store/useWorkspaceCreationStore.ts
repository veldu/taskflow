import { create } from 'zustand';
import { APIError, apiRequest } from '../lib/apiClient';
import { useAISettingsStore } from './useAISettingsStore';
import type {
  WorkspaceCreationContextPatchAction,
  WorkspaceCreationBuildResponse,
  WorkspaceCreationPresentation,
  WorkspaceCreationSession,
  WorkspaceCreationSessionEnvelope,
} from '../types/workspaceCreation';

const FALLBACK_PRESENTATION: WorkspaceCreationPresentation = {
  mode: 'question',
  headline: 'What kind of work are we organizing in this workspace?',
  supporting_lines: [],
};

function normalizeSession(raw: WorkspaceCreationSession): WorkspaceCreationSession {
  return {
    ...raw,
    presentation: raw.presentation ?? FALLBACK_PRESENTATION,
    proposal_preview: raw.proposal_preview ?? null,
    context_chips: raw.context_chips ?? [],
    missing_info: raw.missing_info ?? [],
  };
}

type WorkspaceCreationStore = {
  session: WorkspaceCreationSession | null;
  isLoadingSession: boolean;
  isSendingMessage: boolean;
  isBuildingWorkspace: boolean;
  updatingChipId: string | null;
  error: string | null;
  lastNextAction: WorkspaceCreationSessionEnvelope['next_action'];
  ensureSession: () => Promise<WorkspaceCreationSession | null>;
  sendMessage: (content: string) => Promise<WorkspaceCreationSessionEnvelope | null>;
  patchContextChip: (action: WorkspaceCreationContextPatchAction, chipId: string, value?: string) => Promise<WorkspaceCreationSessionEnvelope | null>;
  discardSession: () => Promise<WorkspaceCreationSession | null>;
  buildWorkspace: (confirmationMessage?: string) => Promise<WorkspaceCreationBuildResponse | null>;
  clearError: () => void;
};

export const useWorkspaceCreationStore = create<WorkspaceCreationStore>()((set, get) => ({
  session: null,
  isLoadingSession: false,
  isSendingMessage: false,
  isBuildingWorkspace: false,
  updatingChipId: null,
  error: null,
  lastNextAction: 'none',

  ensureSession: async () => {
    set({ isLoadingSession: true, error: null });
    try {
      const data = await apiRequest<WorkspaceCreationSessionEnvelope>('/workspace_creation/sessions', {
        method: 'POST',
      });

      const session = normalizeSession(data.session);
      set({
        session,
        isLoadingSession: false,
        lastNextAction: data.next_action,
        error: data.status === 'error' ? data.error_message ?? 'Could not open the AI creation session.' : null,
      });
      return session;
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

    const aiSettings = useAISettingsStore.getState().settings;
    if (aiSettings?.execution_mode === 'cloud' && aiSettings.connection_status !== 'ready') {
      set({ error: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.' });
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
        session: normalizeSession(data.session),
        isSendingMessage: false,
        lastNextAction: data.next_action,
        error: data.status === 'error' ? data.error_message ?? 'The AI message could not be processed.' : null,
      });
      return data;
    } catch (error) {
      console.error(error);
      if (error instanceof APIError && error.code === 'cloud_mode_not_ready') {
        set({
          isSendingMessage: false,
          lastNextAction: 'none',
          error: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.',
        });
        return null;
      }
      set({
        isSendingMessage: false,
        lastNextAction: 'none',
        error: 'The AI message could not be processed.',
      });
      return null;
    }
  },

  patchContextChip: async (action, chipId, value) => {
    const session = get().session;
    if (!session) {
      return null;
    }

    const aiSettings = useAISettingsStore.getState().settings;
    if (aiSettings?.execution_mode === 'cloud' && aiSettings.connection_status !== 'ready') {
      set({ error: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.' });
      return null;
    }

    set({ updatingChipId: chipId, error: null });
    try {
      const data = await apiRequest<WorkspaceCreationSessionEnvelope>(
        `/workspace_creation/sessions/${session.id}/context`,
        {
          method: 'PATCH',
          body: {
            action,
            chip_id: chipId,
            value,
          },
        },
      );

      set({
        session: normalizeSession(data.session),
        updatingChipId: null,
        lastNextAction: data.next_action,
        error: data.status === 'error' ? data.error_message ?? 'The context chip could not be updated.' : null,
      });
      return data;
    } catch (error) {
      console.error(error);
      if (error instanceof APIError && error.code === 'cloud_mode_not_ready') {
        set({
          updatingChipId: null,
          lastNextAction: 'none',
          error: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.',
        });
        return null;
      }
      set({
        updatingChipId: null,
        lastNextAction: 'none',
        error: 'The context chip could not be updated.',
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
      set({ session: null, isLoadingSession: false, lastNextAction: 'none', updatingChipId: null });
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

  buildWorkspace: async (confirmationMessage?: string) => {
    const session = get().session;
    if (!session) {
      return null;
    }

    const aiSettings = useAISettingsStore.getState().settings;
    if (aiSettings?.execution_mode === 'cloud' && aiSettings.connection_status !== 'ready') {
      set({ error: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.' });
      return null;
    }

    set({ isBuildingWorkspace: true, error: null });
    try {
      const data = await apiRequest<WorkspaceCreationBuildResponse>(
        `/workspace_creation/sessions/${session.id}/build`,
        {
          method: 'POST',
          body: confirmationMessage ? { confirmation_message: confirmationMessage } : undefined,
        },
      );
      set({
        session: normalizeSession(data.session),
        isBuildingWorkspace: false,
        updatingChipId: null,
        lastNextAction: 'none',
        error: data.status === 'failed' ? data.error_message ?? 'The workspace could not be built.' : null,
      });
      return data;
    } catch (error) {
      console.error(error);
      if (error instanceof APIError && error.code === 'cloud_mode_not_ready') {
        set({
          isBuildingWorkspace: false,
          updatingChipId: null,
          lastNextAction: 'none',
          error: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.',
        });
        return null;
      }
      set({
        isBuildingWorkspace: false,
        updatingChipId: null,
        lastNextAction: 'none',
        error: 'The workspace could not be built.',
      });
      return null;
    }
  },

  clearError: () => set({ error: null }),
}));
