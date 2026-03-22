import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AppSettings } from '../types/settings';
import { DEFAULT_APP_SETTINGS } from '../types/settings';

type SettingsStore = {
  settings: AppSettings;
  updateSettings: (nextSettings: AppSettings) => void;
  resetSettings: () => void;
};

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      settings: DEFAULT_APP_SETTINGS,
      updateSettings: (nextSettings) => set({ settings: nextSettings }),
      resetSettings: () => set({ settings: DEFAULT_APP_SETTINGS }),
    }),
    {
      name: 'taskflow-app-settings',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      merge: (persistedState, currentState) => {
        const persistedSettings = (persistedState as Partial<SettingsStore> | undefined)?.settings;

        return {
          ...currentState,
          settings: {
            ...DEFAULT_APP_SETTINGS,
            ...persistedSettings,
            profile: {
              ...DEFAULT_APP_SETTINGS.profile,
              ...persistedSettings?.profile,
            },
            appearance: {
              ...DEFAULT_APP_SETTINGS.appearance,
              ...persistedSettings?.appearance,
            },
            workspace: {
              ...DEFAULT_APP_SETTINGS.workspace,
              ...persistedSettings?.workspace,
            },
            interface: {
              ...DEFAULT_APP_SETTINGS.interface,
              ...persistedSettings?.interface,
            },
            ai: {
              ...DEFAULT_APP_SETTINGS.ai,
              ...persistedSettings?.ai,
            },
            planUsage: {
              ...DEFAULT_APP_SETTINGS.planUsage,
              ...persistedSettings?.planUsage,
            },
            advanced: {
              ...DEFAULT_APP_SETTINGS.advanced,
              ...persistedSettings?.advanced,
            },
          },
        };
      },
    },
  ),
);
