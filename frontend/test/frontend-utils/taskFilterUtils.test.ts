import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  applyTaskFilters,
  createDefaultTaskFilters,
  searchTasks,
  sortTasks,
} from '../../src/features/tasks/taskFilterUtils';
import { createTask } from '../helpers/fixtures';

describe('taskFilterUtils', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 10, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('applies combined workflow, state, tag, completion and date filters', () => {
    const matchingTask = createTask({
      id: 'task-match',
      workflow_id: 'workflow-a',
      task_type_id: 'task-type-a',
      column_id: 'state-active',
      current_state_id: 'state-active',
      due_date: '2026-04-02',
      tags: [{ id: 'tag-1', label: 'Urgent', color: '#ef4444' }],
    });

    const completedTask = createTask({
      id: 'task-completed',
      workflow_id: 'workflow-a',
      task_type_id: 'task-type-a',
      column_id: 'state-active',
      current_state_id: 'state-active',
      completed: true,
      due_date: '2026-04-02',
      tags: [{ id: 'tag-1', label: 'Urgent', color: '#ef4444' }],
    });

    const wrongTagTask = createTask({
      id: 'task-other-tag',
      workflow_id: 'workflow-a',
      task_type_id: 'task-type-a',
      column_id: 'state-active',
      current_state_id: 'state-active',
      due_date: '2026-04-02',
      tags: [{ id: 'tag-2', label: 'Later', color: '#38bdf8' }],
    });

    const filters = {
      ...createDefaultTaskFilters(),
      workflowIds: ['workflow-a'],
      taskTypeIds: ['task-type-a'],
      stateTypes: ['active'] as const,
      tagIds: ['tag-1'],
      completion: 'open' as const,
      date: 'today' as const,
    };

    expect(applyTaskFilters(
      [matchingTask, completedTask, wrongTagTask],
      filters,
    ).map((task) => task.id)).toEqual(['task-match']);
  });

  it('filters tasks by epic ids when present', () => {
    const matchingTask = createTask({
      id: 'task-epic-a',
      initiative_id: 'epic-a',
    });
    const otherTask = createTask({
      id: 'task-epic-b',
      initiative_id: 'epic-b',
    });
    const taskWithoutEpic = createTask({
      id: 'task-no-epic',
      initiative_id: null,
    });

    const filters = {
      ...createDefaultTaskFilters(),
      initiativeIds: ['epic-a'],
    };

    expect(applyTaskFilters(
      [matchingTask, otherTask, taskWithoutEpic],
      filters,
    ).map((task) => task.id)).toEqual(['task-epic-a']);
  });

  it('searches title, stripped description HTML and tags', () => {
    const titleTask = createTask({
      id: 'task-title',
      title: 'Plan launch checklist',
    });
    const descriptionTask = createTask({
      id: 'task-description',
      description: '<p>Coordinate <strong>legal review</strong> before release.</p>',
    });
    const tagTask = createTask({
      id: 'task-tag',
      tags: [{ id: 'tag-risk', label: 'Risk', color: '#f97316' }],
    });

    expect(searchTasks([titleTask, descriptionTask, tagTask], 'launch').map((task) => task.id)).toEqual(['task-title']);
    expect(searchTasks([titleTask, descriptionTask, tagTask], 'legal review').map((task) => task.id)).toEqual(['task-description']);
    expect(searchTasks([titleTask, descriptionTask, tagTask], 'risk').map((task) => task.id)).toEqual(['task-tag']);
  });

  it('sorts by due date first and falls back to most recently updated', () => {
    const earliestDue = createTask({
      id: 'task-earliest',
      due_date: '2026-04-03',
      updated_at: '2026-04-01T09:00:00Z',
    });
    const laterDue = createTask({
      id: 'task-later',
      due_date: '2026-04-05',
      updated_at: '2026-04-03T09:00:00Z',
    });
    const noDueNewest = createTask({
      id: 'task-no-due-new',
      due_date: null,
      updated_at: '2026-04-05T09:00:00Z',
    });
    const noDueOlder = createTask({
      id: 'task-no-due-old',
      due_date: null,
      updated_at: '2026-04-02T09:00:00Z',
    });

    expect(sortTasks(
      [noDueOlder, laterDue, noDueNewest, earliestDue],
      'due_date_asc',
    ).map((task) => task.id)).toEqual([
      'task-earliest',
      'task-later',
      'task-no-due-new',
      'task-no-due-old',
    ]);

    expect(sortTasks(
      [earliestDue, noDueOlder, noDueNewest],
      'updated_desc',
    ).map((task) => task.id)).toEqual([
      'task-no-due-new',
      'task-no-due-old',
      'task-earliest',
    ]);
  });

  it('treats due dates as date-only keys in filters around local midnight', () => {
    vi.setSystemTime(new Date(2026, 3, 2, 23, 59, 0));

    const overdueTask = createTask({
      id: 'task-overdue',
      due_date: '2026-04-01',
    });
    const todayTask = createTask({
      id: 'task-today',
      due_date: '2026-04-02',
    });
    const tomorrowTask = createTask({
      id: 'task-tomorrow',
      due_date: '2026-04-03',
    });

    expect(applyTaskFilters(
      [overdueTask, todayTask, tomorrowTask],
      {
        ...createDefaultTaskFilters(),
        date: 'overdue',
      },
    ).map((task) => task.id)).toEqual(['task-overdue']);

    expect(applyTaskFilters(
      [overdueTask, todayTask, tomorrowTask],
      {
        ...createDefaultTaskFilters(),
        date: 'today',
      },
    ).map((task) => task.id)).toEqual(['task-today']);

    expect(applyTaskFilters(
      [overdueTask, todayTask, tomorrowTask],
      {
        ...createDefaultTaskFilters(),
        date: 'this_week',
      },
    ).map((task) => task.id)).toEqual(['task-today', 'task-tomorrow']);
  });
});
