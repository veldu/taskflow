import { describe, expect, it } from 'vitest';
import {
  buildCalendarDeadlinesFromTasks,
  buildTimedLayouts,
  filterTasksForCalendar,
  normalizeCalendarConfig,
  syncScheduleBlocksWithTasks,
  syncTimeEntriesWithTasks,
} from '../../src/features/CalendarWidget/calendarHelpers';
import { createTask } from '../helpers/fixtures';
import type { TaskScheduleBlockEntity, TaskTimeEntryEntity } from '../../src/types/temporal';

describe('calendarHelpers', () => {
  it('normalizes config and filters tasks using widget filters', () => {
    const config = normalizeCalendarConfig({
      view: 'day',
      timelineZoom: 9,
      filters: {
        workflowIds: ['workflow-a'],
        taskTypeIds: ['task-type-a'],
        includeCompletedTasks: false,
      },
      showWeekends: false,
    });

    const visibleTask = createTask({
      id: 'task-visible',
      workflow_id: 'workflow-a',
      task_type_id: 'task-type-a',
    });
    const hiddenCompletedTask = createTask({
      id: 'task-completed',
      workflow_id: 'workflow-a',
      task_type_id: 'task-type-a',
      completed: true,
    });
    const hiddenWorkflowTask = createTask({
      id: 'task-other-workflow',
      workflow_id: 'workflow-b',
      task_type_id: 'task-type-a',
    });

    expect(config.view).toBe('three_day');
    expect(config.timelineZoom).toBe(2.5);
    expect(config.showWeekends).toBe(false);
    expect(filterTasksForCalendar(
      [visibleTask, hiddenCompletedTask, hiddenWorkflowTask],
      config,
    ).map((task) => task.id)).toEqual(['task-visible']);
    expect(filterTasksForCalendar(
      [visibleTask, hiddenCompletedTask, hiddenWorkflowTask],
      config,
      { includeCompletedTasks: true },
    ).map((task) => task.id)).toEqual(['task-visible', 'task-completed']);
  });

  it('builds deadline items inside the visible range and reconciles time metadata', () => {
    const refreshedTask = createTask({
      id: 'task-deadline',
      title: 'Updated title',
      initiative_id: 'initiative-1',
      due_date: '2026-04-02',
    });
    const outsideRangeTask = createTask({
      id: 'task-outside',
      title: 'Outside range',
      due_date: '2026-04-10',
    });

    const deadlines = buildCalendarDeadlinesFromTasks(
      [outsideRangeTask, refreshedTask],
      '2026-04-01T00:00:00Z',
      '2026-04-03T00:00:00Z',
    );

    expect(deadlines).toEqual([
      expect.objectContaining({
        id: 'deadline:task-deadline:2026-04-02',
        task_id: 'task-deadline',
        task_title: 'Updated title',
        initiative_id: 'initiative-1',
        due_date: '2026-04-02',
      }),
    ]);

    const taskById = new Map([[refreshedTask.id, refreshedTask]]);

    const blocks: TaskScheduleBlockEntity[] = [{
      id: 'block-1',
      workspace_id: 'workspace-1',
      task_id: 'task-deadline',
      task_title: 'Old title',
      initiative_id: null,
      starts_at: '2026-04-02T09:00:00',
      ends_at: '2026-04-02T10:00:00',
      all_day: false,
      status: 'planned',
      source: 'manual',
      created_at: '2026-04-01T09:00:00Z',
      updated_at: '2026-04-01T09:00:00Z',
    }];

    const entries: TaskTimeEntryEntity[] = [{
      id: 'entry-1',
      workspace_id: 'workspace-1',
      task_id: 'task-deadline',
      task_title: 'Old title',
      initiative_id: null,
      started_at: '2026-04-02T11:00:00',
      ended_at: '2026-04-02T12:00:00',
      source: 'manual',
      notes: '',
      metadata: {},
      created_at: '2026-04-01T09:00:00Z',
      updated_at: '2026-04-01T09:00:00Z',
    }];

    expect(syncScheduleBlocksWithTasks(blocks, taskById)[0]).toMatchObject({
      task_title: 'Updated title',
      initiative_id: 'initiative-1',
    });
    expect(syncTimeEntriesWithTasks(entries, taskById)[0]).toMatchObject({
      task_title: 'Updated title',
      initiative_id: 'initiative-1',
    });
  });

  it('calculates timed layouts with overlap-aware columns', () => {
    const layouts = buildTimedLayouts([
      {
        id: 'event-1',
        kind: 'event',
        title: 'Event 1',
        color: '#38bdf8',
        startsAt: '2026-04-02T09:00:00',
        endsAt: '2026-04-02T10:00:00',
        item: {
          id: 'event-1',
          workspace_id: 'workspace-1',
          title: 'Event 1',
          description: '',
          starts_at: '2026-04-02T09:00:00',
          ends_at: '2026-04-02T10:00:00',
          all_day: false,
          timezone: 'Europe/Madrid',
          color: null,
          location: null,
          status: 'confirmed',
          created_at: '2026-04-01T09:00:00Z',
          updated_at: '2026-04-01T09:00:00Z',
        },
      },
      {
        id: 'block-1',
        kind: 'block',
        title: 'Block 1',
        color: '#22c55e',
        startsAt: '2026-04-02T09:30:00',
        endsAt: '2026-04-02T10:30:00',
        item: {
          id: 'block-1',
          workspace_id: 'workspace-1',
          task_id: 'task-1',
          task_title: 'Task 1',
          initiative_id: null,
          starts_at: '2026-04-02T09:30:00',
          ends_at: '2026-04-02T10:30:00',
          all_day: false,
          status: 'planned',
          source: 'manual',
          created_at: '2026-04-01T09:00:00Z',
          updated_at: '2026-04-01T09:00:00Z',
        },
      },
    ], 80);

    expect(layouts).toHaveLength(2);
    expect(layouts[0]).toMatchObject({
      columnIndex: 0,
      columnCount: 2,
      top: 720,
    });
    expect(layouts[1]).toMatchObject({
      columnIndex: 1,
      columnCount: 2,
      top: 760,
    });
  });
});
