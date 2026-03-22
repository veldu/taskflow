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
    },
  ),
);
