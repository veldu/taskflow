import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useWorkspaceUIStore } from '../../src/store/useWorkspaceUIStore';

describe('useWorkspaceUIStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useWorkspaceUIStore.setState(useWorkspaceUIStore.getInitialState(), true);
  });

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
      useWorkspaceUIStore.getState().setPageZoom('page-1', 99);
      useWorkspaceUIStore.getState().setActivePage('workspace-42', 'page-1');
      useWorkspaceUIStore.getState().registerOpenedWorkspace('workspace-42');
    });

    const rawPersisted = window.localStorage.getItem('taskflow-workspace-ui');
    expect(rawPersisted).not.toBeNull();

    const persisted = JSON.parse(rawPersisted as string) as {
      state: Record<string, unknown>;
    };

    expect(persisted.state).toEqual({
      pageViewportById: {
        'page-1': {
          x: 0,
          y: 0,
          zoom: 1.5,
        },
      },
      activePageIdByWorkspace: {
        'workspace-42': 'page-1',
      },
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

  it('clears widget focus when switching to a different page', () => {
    act(() => {
      useWorkspaceUIStore.getState().setFocusedWidgetId('widget-1');
      useWorkspaceUIStore.getState().setActivePage('workspace-1', 'page-1');
    });

    expect(useWorkspaceUIStore.getState().focusedWidgetId).toBeNull();
    expect(useWorkspaceUIStore.getState().activePageIdByWorkspace['workspace-1']).toBe('page-1');
  });

  it('keeps widget focus when reaffirming the same active page', () => {
    act(() => {
      useWorkspaceUIStore.getState().setActivePage('workspace-1', 'page-1');
      useWorkspaceUIStore.getState().setFocusedWidgetId('widget-1');
      useWorkspaceUIStore.getState().setActivePage('workspace-1', 'page-1');
    });

    expect(useWorkspaceUIStore.getState().focusedWidgetId).toBe('widget-1');
  });
});
