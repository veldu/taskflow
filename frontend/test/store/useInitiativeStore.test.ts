import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InitiativeEntity } from '../../src/types/temporal';
import { useTaskStore } from '../../src/store/useTaskStore';
import { useInitiativeStore } from '../../src/store/useInitiativeStore';
import { createTask } from '../helpers/fixtures';

const baseInitiative = (id: string): InitiativeEntity => ({
  id,
  workspace_id: 'workspace-1',
  title: `Initiative ${id}`,
  description: '',
  color: '#38bdf8',
  status: 'active',
  target_date: null,
  progress: 0,
  total_task_count: 0,
  completed_task_count: 0,
  created_at: '2026-04-01T09:00:00Z',
  updated_at: '2026-04-02T09:00:00Z',
});

describe('useInitiativeStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useInitiativeStore.setState({
      initiativesByWorkspace: {},
      initiativesLoadedByWorkspace: {},
      initiativesLoadingByWorkspace: {},
    });
    useTaskStore.setState({
      tasksByWorkspace: {},
      tasksLoadingByWorkspace: {},
      tasksLoadedByWorkspace: {},
    });
  });

  it('clears linked task initiative ids when deleting an initiative', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    } as Response);

    useInitiativeStore.setState({
      initiativesByWorkspace: {
        'workspace-1': [baseInitiative('initiative-1'), baseInitiative('initiative-2')],
      },
      initiativesLoadedByWorkspace: {
        'workspace-1': true,
      },
    });
    useTaskStore.setState({
      tasksByWorkspace: {
        'workspace-1': [
          createTask({ id: 'task-1', initiative_id: 'initiative-1' }),
          createTask({ id: 'task-2', initiative_id: 'initiative-1' }),
          createTask({ id: 'task-3', initiative_id: 'initiative-2' }),
        ],
      },
      tasksLoadedByWorkspace: {
        'workspace-1': true,
      },
    });

    await act(async () => {
      await useInitiativeStore.getState().deleteInitiative('workspace-1', 'initiative-1');
    });

    expect(useInitiativeStore.getState().initiativesByWorkspace['workspace-1']).toEqual([
      expect.objectContaining({ id: 'initiative-2' }),
    ]);
    expect(useTaskStore.getState().tasksByWorkspace['workspace-1']).toEqual([
      expect.objectContaining({ id: 'task-1', initiative_id: null }),
      expect.objectContaining({ id: 'task-2', initiative_id: null }),
      expect.objectContaining({ id: 'task-3', initiative_id: 'initiative-2' }),
    ]);
    expect(globalThis.fetch).toHaveBeenCalledWith('http://localhost:8000/api/initiatives/initiative-1', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
    });
  });
});
