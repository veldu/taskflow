import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import type {
  AISettingsState,
  AISettingsUpdate,
  AITestConnectionResponse,
} from '../types/aiSettings';

type AISettingsStore = {
  settings: AISettingsState | null;
  isLoading: boolean;
  isSavingSettings: boolean;
  isSavingKey: boolean;
  isTestingConnection: boolean;
  error: string | null;
  loadSettings: () => Promise<AISettingsState | null>;
  saveSettings: (payload: AISettingsUpdate) => Promise<AISettingsState | null>;
  saveApiKey: (apiKey: string) => Promise<AISettingsState | null>;
  deleteApiKey: () => Promise<AISettingsState | null>;
  testConnection: () => Promise<AITestConnectionResponse | null>;
  clearError: () => void;
};

export const useAISettingsStore = create<AISettingsStore>()((set) => ({
  settings: null,
  isLoading: false,
  isSavingSettings: false,
  isSavingKey: false,
  isTestingConnection: false,
  error: null,

  loadSettings: async () => {
    set({ isLoading: true, error: null });
    try {
      const settings = await apiRequest<AISettingsState>('/settings/ai');
      set({ settings, isLoading: false });
      return settings;
    } catch (error) {
      console.error(error);
      set({ isLoading: false, error: 'Could not load AI connection settings.' });
      return null;
    }
  },

  saveSettings: async (payload) => {
    set({ isSavingSettings: true, error: null });
    try {
      const settings = await apiRequest<AISettingsState>('/settings/ai', {
        method: 'PUT',
        body: payload,
      });
      set({ settings, isSavingSettings: false });
      return settings;
    } catch (error) {
      console.error(error);
      set({ isSavingSettings: false, error: 'Could not save AI connection settings.' });
      return null;
    }
  },

  saveApiKey: async (apiKey) => {
    set({ isSavingKey: true, error: null });
    try {
      const settings = await apiRequest<AISettingsState>('/settings/ai/credentials', {
        method: 'POST',
        body: { api_key: apiKey },
      });
      set({ settings, isSavingKey: false });
      return settings;
    } catch (error) {
      console.error(error);
      set({ isSavingKey: false, error: 'Could not save the cloud API key.' });
      return null;
    }
  },

  deleteApiKey: async () => {
    set({ isSavingKey: true, error: null });
    try {
      const settings = await apiRequest<AISettingsState>('/settings/ai/credentials', {
        method: 'DELETE',
      });
      set({ settings, isSavingKey: false });
      return settings;
    } catch (error) {
      console.error(error);
      set({ isSavingKey: false, error: 'Could not remove the cloud API key.' });
      return null;
    }
  },

  testConnection: async () => {
    set({ isTestingConnection: true, error: null });
    try {
      const response = await apiRequest<AITestConnectionResponse>('/settings/ai/test', {
        method: 'POST',
      });
      set({
        settings: response.settings,
        isTestingConnection: false,
        error: response.status === 'error' ? response.message : null,
      });
      return response;
    } catch (error) {
      console.error(error);
      set({ isTestingConnection: false, error: 'Could not validate the cloud connection.' });
      return null;
    }
  },

  clearError: () => set({ error: null }),
}));
