import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useWorkflowStore } from '../../src/store/useWorkflowStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import type { TaskEntity } from '../../src/types/widget';
import { useTaskStore } from '../../src/store/useTaskStore';

describe('useTaskStore', () => {
  beforeEach(() => {
    act(() => {
      useTaskStore.getState().clearTaskCache();
      useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
      useWorkflowStore.setState(useWorkflowStore.getInitialState(), true);
    });
    vi.clearAllMocks();
  });

  it('normalizes AI task payloads before caching them', () => {
    act(() => {
      useTaskStore.getState().upsertTaskInWorkspace('workspace-1', {
        id: 'task-1',
        workspace_id: 'workspace-1',
        workflow_id: 'board-1',
        current_state_id: 'todo',
        title: 'Ship it',
        description: '<p>done</p>',
        tags: [],
        position: 1000,
        created_at: '2026-03-22T10:00:00.000Z',
        updated_at: '2026-03-22T10:05:00.000Z',
      } as TaskEntity);
    });

    const task = useTaskStore.getState().tasksByWorkspace['workspace-1']?.[0];

    expect(task).toBeDefined();
    expect(task?.board_widget_id).toBe('board-1');
    expect(task?.column_id).toBe('todo');
    expect(task?.allowed_transition_state_ids).toEqual([]);
    expect(task?.completed_at).toBeNull();
    expect(task?.workflow.id).toBe('board-1');
    expect(task?.workflow.column_order).toEqual(['todo']);
    expect(task?.workflow.columns.todo).toEqual({
      id: 'todo',
      title: 'Current state',
      color: '#94a3b8',
      kind: 'pending',
    });
  });

  it('hydrates the optimistic workflow snapshot when moving a task to another workflow', async () => {
    let resolveFetch: ((value: Response) => void) | null = null;
    vi.mocked(globalThis.fetch).mockImplementation(() => new Promise((resolve) => {
      resolveFetch = resolve as (value: Response) => void;
    }));

    act(() => {
      useWorkspaceStore.setState({
        ...useWorkspaceStore.getInitialState(),
        workspaces: [{
          id: 'workspace-1',
          name: 'Workspace',
          description: null,
          is_pinned: false,
          created_at: '2026-03-22T10:00:00.000Z',
          updated_at: '2026-03-22T10:00:00.000Z',
          metadata_config: {},
          widgets: [],
        }],
        activeWorkspaceId: 'workspace-1',
        isLoading: false,
      });
      useWorkflowStore.setState({
        ...useWorkflowStore.getInitialState(),
        workflowsByWorkspace: {
          'workspace-1': [{
            id: 'workflow-closed',
            workspace_id: 'workspace-1',
            name: 'Closed flow',
            mode: 'reusable',
            states: [
              {
                id: 'closed-todo',
                workflow_id: 'workflow-closed',
                name: 'Todo',
                color: '#64748b',
                position: 0,
                category: 'pending',
                created_at: '2026-03-22T10:00:00.000Z',
                updated_at: '2026-03-22T10:00:00.000Z',
              },
              {
                id: 'closed-done',
                workflow_id: 'workflow-closed',
                name: 'Done',
                color: '#22c55e',
                position: 1,
                category: 'done',
                created_at: '2026-03-22T10:00:00.000Z',
                updated_at: '2026-03-22T10:00:00.000Z',
              },
            ],
            transitions: [],
            created_at: '2026-03-22T10:00:00.000Z',
            updated_at: '2026-03-22T10:00:00.000Z',
          }],
        },
      });
      useTaskStore.getState().upsertTaskInWorkspace('workspace-1', {
        id: 'task-1',
        workspace_id: 'workspace-1',
        workflow_id: 'workflow-open',
        current_state_id: 'open-done',
        title: 'Ship it',
        description: '<p>done</p>',
        completed: true,
        completed_at: '2026-03-22T11:00:00.000Z',
        tags: [],
        position: 1000,
        created_at: '2026-03-22T10:00:00.000Z',
        updated_at: '2026-03-22T10:05:00.000Z',
      } as TaskEntity);
    });

    void useTaskStore.getState().updateTask('workspace-1', 'task-1', {
      workflow_id: 'workflow-closed',
      current_state_id: 'closed-todo',
    });

    const task = useTaskStore.getState().tasksByWorkspace['workspace-1']?.[0];

    expect(task?.workflow_id).toBe('workflow-closed');
    expect(task?.board_widget_id).toBe('workflow-closed');
    expect(task?.workflow.id).toBe('workflow-closed');
    expect(task?.workflow.column_order).toEqual(['closed-todo', 'closed-done']);
    expect(task?.workflow.columns['closed-todo']).toEqual({
      id: 'closed-todo',
      title: 'Todo',
      color: '#64748b',
      kind: 'pending',
    });
    expect(task?.workflow.completion_mode).toBe('workflow_terminal');

    resolveFetch?.({
      ok: true,
      status: 200,
      json: async () => task,
    } as Response);
    await Promise.resolve();
  });
});
