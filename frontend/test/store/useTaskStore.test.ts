import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TaskEntity } from '../../src/types/widget';
import { useTaskStore } from '../../src/store/useTaskStore';

describe('useTaskStore', () => {
  it('normalizes AI task payloads before caching them', () => {
    act(() => {
      useTaskStore.getState().clearTaskCache();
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
});
