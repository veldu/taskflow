import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AppSettings } from '../types/settings';
import { DEFAULT_APP_SETTINGS } from '../types/settings';
import { getThemePresetById } from '../lib/appearance';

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
      version: 3,
      migrate: (persistedState, version) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return persistedState;
        }

        if (version >= 3) {
          return persistedState;
        }

        const storeState = persistedState as Partial<SettingsStore>;
        const legacyPresetId = storeState.settings?.appearance?.themePresetId;
        const presetId =
          legacyPresetId === 'default-sky' || legacyPresetId === 'sky-haze'
            ? 'mist'
            : legacyPresetId;
        const preset = presetId ? getThemePresetById(presetId) : undefined;

        if (!preset || !storeState.settings) {
          return persistedState;
        }

        return {
          ...storeState,
          settings: {
            ...storeState.settings,
            appearance: {
              ...storeState.settings.appearance,
              themePresetId: preset.id,
              themeColor: preset.color,
            },
          },
        };
      },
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
