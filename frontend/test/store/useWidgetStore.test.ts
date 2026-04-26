import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useWidgetStore } from '../../src/store/useWidgetStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import { createWidget, createWorkspace } from '../helpers/fixtures';
import { resetAllStores } from '../helpers/resetStores';

describe('useWidgetStore', () => {
  beforeEach(() => {
    resetAllStores();
    vi.clearAllMocks();
  });

  it('skips layout persistence when the widget no longer exists in the workspace store', async () => {
    const widget = createWidget({ id: 'widget-missing' });

    useWorkspaceStore.setState({
      workspaces: [createWorkspace({ widgets: [widget] })],
      activeWorkspaceId: 'workspace-1',
      isLoading: false,
      error: undefined,
    });

    useWorkspaceStore.setState({
      workspaces: [createWorkspace({ widgets: [] })],
    });

    await useWidgetStore.getState().moveWidget('widget-missing', {
      x: 320,
      y: 180,
      w: 420,
      h: 320,
      zIndex: 2,
    });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().error).toBeUndefined();
  });
});
