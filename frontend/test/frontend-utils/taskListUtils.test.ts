import { describe, expect, it } from 'vitest';
import {
  countActiveTaskFilters,
  getCompletedDateMeta,
  hasActiveTaskFilters,
  normalizeTaskListConfig,
} from '../../src/features/TaskListWidget/taskListUtils';

describe('taskListUtils', () => {
  it('normalizes legacy config and invalid values into the current contract', () => {
    const normalized = normalizeTaskListConfig({
      boardId: 'board-legacy',
      showCompleted: false,
      filters: {
        stateIds: ['state-123'],
        taskTypeIds: ['type-a', 42, ''],
        tagIds: ['tag-a', null],
        completion: 'not-valid',
        date: 'bad-value',
      },
      sort: 'not-valid',
    });

    expect(normalized).toEqual({
      version: 6,
      filters: {
        workflowIds: ['board-legacy'],
        taskTypeIds: ['type-a'],
        initiativeIds: [],
        stateTypes: [],
        stateId: 'state-123',
        tagIds: ['tag-a'],
        completion: 'open',
        date: 'all',
      },
      sort: 'due_date_asc',
      display: {
        showCompleteButton: true,
        showDueDate: true,
        showEpic: true,
        showState: true,
        showTags: true,
        showTaskType: true,
        showWorkflow: true,
      },
    });
  });

  it('detects and counts active filters consistently', () => {
    const filters = normalizeTaskListConfig({
      filters: {
        workflowIds: ['workflow-1'],
        taskTypeIds: ['task-type-1'],
        stateTypes: ['active'],
        stateId: 'state-1',
        tagIds: ['tag-1', 'tag-2'],
        completion: 'completed',
        date: 'overdue',
      },
    }).filters;

    expect(hasActiveTaskFilters(filters)).toBe(true);
    expect(countActiveTaskFilters(filters)).toBe(8);
  });

  it('formats completed dates only for completed tasks', () => {
    const completedMeta = getCompletedDateMeta('2026-04-18T14:30:00', true);

    expect(completedMeta?.label).toMatch(/^Done /);
    expect(completedMeta?.label).toContain('18');
    expect(getCompletedDateMeta('2026-04-18T14:30:00', false)).toBeNull();
    expect(getCompletedDateMeta(null, true)).toBeNull();
  });
});
