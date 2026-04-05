import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSettingsStore } from '../../src/store/useSettingsStore';

describe('useSettingsStore', () => {
  it('merges missing workspace keyboard navigation settings from persisted state', async () => {
    window.localStorage.setItem('taskflow-app-settings', JSON.stringify({
      state: {
        settings: {
          workspace: {
            showGrid: false,
            defaultWorkspaceName: 'Legacy space',
          },
        },
      },
      version: 3,
    }));

    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().settings.workspace).toMatchObject({
      showGrid: false,
      defaultWorkspaceName: 'Legacy space',
      keyboardNavigationEnabled: true,
      keyboardNavigationPreset: 'wasd',
    });
  });

  it('persists workspace keyboard navigation preferences', () => {
    act(() => {
      const current = useSettingsStore.getState().settings;
      useSettingsStore.getState().updateSettings({
        ...current,
        workspace: {
          ...current.workspace,
          keyboardNavigationEnabled: true,
          keyboardNavigationPreset: 'left-handed-ijkl',
        },
      });
    });

    const rawPersisted = window.localStorage.getItem('taskflow-app-settings');
    expect(rawPersisted).not.toBeNull();

    const persisted = JSON.parse(rawPersisted as string) as {
      state: {
        settings: {
          workspace: {
            keyboardNavigationEnabled: boolean;
            keyboardNavigationPreset: string;
          };
        };
      };
    };

    expect(persisted.state.settings.workspace).toMatchObject({
      keyboardNavigationEnabled: true,
      keyboardNavigationPreset: 'left-handed-ijkl',
    });
  });
});
