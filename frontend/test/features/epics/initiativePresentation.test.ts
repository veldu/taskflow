import { describe, expect, it } from 'vitest';
import { deriveInitiativePresentations } from '../../../src/features/epics/initiativePresentation';
import type { InitiativeEntity } from '../../../src/types/temporal';
import { createTask } from '../../helpers/fixtures';

describe('initiativePresentation', () => {
  it('derives epic counts and progress from live tasks', () => {
    const initiatives: InitiativeEntity[] = [
      {
        id: 'initiative-1',
        workspace_id: 'workspace-1',
        title: 'Launch',
        description: '',
        color: '#38bdf8',
        status: 'active',
        target_date: '2026-04-10',
        progress: 0,
        total_task_count: 0,
        completed_task_count: 0,
        created_at: '2026-04-01T09:00:00Z',
        updated_at: '2026-04-02T09:00:00Z',
      },
    ];
    const tasks = [
      createTask({
        id: 'task-done',
        initiative_id: 'initiative-1',
        completed: true,
      }),
      createTask({
        id: 'task-open',
        initiative_id: 'initiative-1',
        completed: false,
      }),
      createTask({
        id: 'task-other',
        initiative_id: 'initiative-2',
        completed: true,
      }),
    ];

    expect(deriveInitiativePresentations(initiatives, tasks)).toEqual([
      expect.objectContaining({
        id: 'initiative-1',
        progress: 0.5,
        total_task_count: 2,
        completed_task_count: 1,
        status: 'active',
      }),
    ]);
  });

  it('marks an active epic as completed when all linked tasks are done', () => {
    const initiatives: InitiativeEntity[] = [
      {
        id: 'initiative-1',
        workspace_id: 'workspace-1',
        title: 'Launch',
        description: '',
        color: '#38bdf8',
        status: 'active',
        target_date: null,
        progress: 0,
        total_task_count: 0,
        completed_task_count: 0,
        created_at: '2026-04-01T09:00:00Z',
        updated_at: '2026-04-02T09:00:00Z',
      },
    ];
    const tasks = [
      createTask({
        id: 'task-done-1',
        initiative_id: 'initiative-1',
        completed: true,
      }),
      createTask({
        id: 'task-done-2',
        initiative_id: 'initiative-1',
        completed: true,
      }),
    ];

    expect(deriveInitiativePresentations(initiatives, tasks)[0]).toMatchObject({
      progress: 1,
      total_task_count: 2,
      completed_task_count: 2,
      status: 'completed',
    });
  });
});
