import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MAX_WORKSPACE_ZOOM } from '../../src/features/workspace/workspaceZoom';
import { useWorkspaceUIStore } from '../../src/store/useWorkspaceUIStore';

describe('useWorkspaceUIStore', () => {
  it('keeps recent workspaces unique, capped and updates last active workspace', () => {
    act(() => {
      Array.from({ length: 14 }, (_, index) => `workspace-${index + 1}`).forEach((workspaceId) => {
        useWorkspaceUIStore.getState().registerOpenedWorkspace(workspaceId);
      });
      useWorkspaceUIStore.getState().registerOpenedWorkspace('workspace-5');
    });

    expect(useWorkspaceUIStore.getState().lastActiveWorkspaceId).toBe('workspace-5');
    expect(useWorkspaceUIStore.getState().recentWorkspaceIds).toEqual([
      'workspace-5',
      'workspace-14',
      'workspace-13',
      'workspace-12',
      'workspace-11',
      'workspace-10',
      'workspace-9',
      'workspace-8',
      'workspace-7',
      'workspace-6',
      'workspace-4',
      'workspace-3',
    ]);
  });

  it('persists only the intended UI subset and clamps zoom before saving', () => {
    act(() => {
      useWorkspaceUIStore.getState().setFocusedWidgetId('widget-1');
      useWorkspaceUIStore.getState().openTaskDetails('task-1');
      useWorkspaceUIStore.getState().setWorkspaceZoom('workspace-42', 99);
      useWorkspaceUIStore.getState().registerOpenedWorkspace('workspace-42');
    });

    const rawPersisted = window.localStorage.getItem('taskflow-workspace-ui');
    expect(rawPersisted).not.toBeNull();

    const persisted = JSON.parse(rawPersisted as string) as {
      state: Record<string, unknown>;
    };

    expect(persisted.state).toEqual({
      workspaceViewportById: { 'workspace-42': { x: 0, y: 0, zoom: MAX_WORKSPACE_ZOOM } },
      lastActiveWorkspaceId: 'workspace-42',
      recentWorkspaceIds: ['workspace-42'],
    });
    expect(persisted.state.focusedWidgetId).toBeUndefined();
    expect(persisted.state.openedTaskId).toBeUndefined();
  });

  it('manages epic modal state and pending initiative selection outside persisted UI', () => {
    act(() => {
      useWorkspaceUIStore.getState().openEpicCreateModal({ sourceTaskId: 'task-1' });
      useWorkspaceUIStore.getState().setPendingTaskInitiativeSelection({
        initiativeId: 'epic-1',
        taskId: 'task-1',
        forTaskDraft: false,
      });
      useWorkspaceUIStore.getState().closeEpicModal();
    });

    expect(useWorkspaceUIStore.getState().epicModalState).toBeNull();
    expect(useWorkspaceUIStore.getState().pendingTaskInitiativeSelection).toEqual({
      initiativeId: 'epic-1',
      taskId: 'task-1',
      forTaskDraft: false,
    });

    const rawPersisted = window.localStorage.getItem('taskflow-workspace-ui');
    const persisted = JSON.parse(rawPersisted as string) as {
      state: Record<string, unknown>;
    };

    expect(persisted.state.epicModalState).toBeUndefined();
    expect(persisted.state.pendingTaskInitiativeSelection).toBeUndefined();
  });
});
