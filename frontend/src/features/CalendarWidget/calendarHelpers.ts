import type { TaskEntity, CalendarWidgetConfig } from '../../types/widget';
import type {
  DeadlineEntity,
  EventEntity,
  InitiativeEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import {
  formatLocalDateKey,
  formatLocalDateTime,
  parseLocalDateKey,
} from './calendarUtils';
import { getEventTypeConfig, getEventTypeIcon } from './calendarEventPresentation';
import type {
  CalendarDragInteractionState,
  TimedItemLayout,
  TimedRenderableItem,
} from './calendarTypes';
import {
  MAX_TIMELINE_ZOOM,
  MINUTES_STEP,
  MIN_ITEM_MINUTES,
  MIN_TIMELINE_ZOOM,
} from './calendarConstants';

export const normalizeCalendarConfig = (config?: unknown): CalendarWidgetConfig => {
  const value = (config ?? {}) as Partial<CalendarWidgetConfig>;
  const normalizedView = value.view === 'day' ? 'three_day' : value.view ?? 'week';
  return {
    version: 1,
    view: normalizedView,
    focusDate: value.focusDate ?? null,
    timelineZoom: clamp(value.timelineZoom ?? 1, MIN_TIMELINE_ZOOM, MAX_TIMELINE_ZOOM),
    visibleLayers: value.visibleLayers ?? ['events', 'deadlines', 'planned', 'tracked', 'epics'],
    filters: {
      workflowIds: value.filters?.workflowIds ?? [],
      taskTypeIds: value.filters?.taskTypeIds ?? [],
      initiativeIds: value.filters?.initiativeIds ?? [],
      includeCompletedTasks: value.filters?.includeCompletedTasks ?? false,
    },
    showWeekends: value.showWeekends ?? true,
  };
};

export const filterTasksForCalendar = (
  tasks: TaskEntity[],
  config: CalendarWidgetConfig,
  options?: {
    includeCompletedTasks?: boolean;
  },
): TaskEntity[] => tasks.filter((task) => {
  const includeCompletedTasks = options?.includeCompletedTasks ?? config.filters.includeCompletedTasks;
  if (!includeCompletedTasks && task.completed) {
    return false;
  }
  if (config.filters.workflowIds.length > 0 && !config.filters.workflowIds.includes(task.workflow_id)) {
    return false;
  }
  if (config.filters.taskTypeIds.length > 0 && !config.filters.taskTypeIds.includes(task.task_type_id ?? '')) {
    return false;
  }
  if (config.filters.initiativeIds.length > 0 && !config.filters.initiativeIds.includes(task.initiative_id ?? '')) {
    return false;
  }
  return true;
});

export type EpicMilestone = {
  id: string;
  initiativeId: string;
  title: string;
  color: string;
  targetDate: string;
  status: InitiativeEntity['status'];
  progress: number;
  totalTaskCount: number;
  completedTaskCount: number;
};

export const buildEpicMilestones = (
  initiatives: InitiativeEntity[],
  rangeFrom: string,
  rangeTo: string,
  initiativeIds: string[],
): EpicMilestone[] => {
  const rangeFromDate = new Date(rangeFrom);
  const rangeToDate = new Date(rangeTo);
  const rangeFromKey = formatLocalDateKey(rangeFromDate);
  const rangeToKey = formatLocalDateKey(new Date(rangeToDate.getTime() - 1));
  const initiativeFilter = initiativeIds.length > 0 ? new Set(initiativeIds) : null;

  return initiatives
    .filter((initiative) => initiative.target_date)
    .filter((initiative) => !initiativeFilter || initiativeFilter.has(initiative.id))
    .filter((initiative) => {
      const targetDate = initiative.target_date as string;
      return targetDate >= rangeFromKey && targetDate <= rangeToKey;
    })
    .map((initiative) => ({
      id: `epic:${initiative.id}:${initiative.target_date}`,
      initiativeId: initiative.id,
      title: initiative.title,
      color: initiative.color ?? '#38bdf8',
      targetDate: initiative.target_date as string,
      status: initiative.status,
      progress: initiative.progress,
      totalTaskCount: initiative.total_task_count,
      completedTaskCount: initiative.completed_task_count,
    }))
    .sort((left, right) => {
      if (left.targetDate !== right.targetDate) {
        return left.targetDate.localeCompare(right.targetDate);
      }
      return left.title.localeCompare(right.title);
    });
};

export const buildCalendarDeadlinesFromTasks = (
  tasks: TaskEntity[],
  rangeFrom: string,
  rangeTo: string,
): DeadlineEntity[] => {
  const rangeFromDate = new Date(rangeFrom);
  const rangeToDate = new Date(rangeTo);
  const rangeFromKey = formatLocalDateKey(rangeFromDate);
  const rangeToKey = formatLocalDateKey(new Date(rangeToDate.getTime() - 1));

  return tasks
    .filter((task) => task.due_date && task.due_date >= rangeFromKey && task.due_date <= rangeToKey)
    .map((task) => ({
      id: `deadline:${task.id}:${task.due_date}`,
      workspace_id: task.workspace_id,
      task_id: task.id,
      task_title: task.title,
      initiative_id: task.initiative_id,
      due_date: task.due_date as string,
      completed: task.completed,
    }))
    .sort((left, right) => {
      if (left.due_date !== right.due_date) {
        return left.due_date.localeCompare(right.due_date);
      }
      return left.task_title.localeCompare(right.task_title);
    });
};

export const syncScheduleBlocksWithTasks = (
  blocks: TaskScheduleBlockEntity[],
  taskById: ReadonlyMap<string, TaskEntity>,
): TaskScheduleBlockEntity[] => blocks.map((block) => {
  const task = taskById.get(block.task_id);
  if (!task) {
    return block;
  }

  if (block.task_title === task.title && block.initiative_id === task.initiative_id) {
    return block;
  }

  return {
    ...block,
    task_title: task.title,
    initiative_id: task.initiative_id,
  };
});

export const syncTimeEntriesWithTasks = (
  entries: TaskTimeEntryEntity[],
  taskById: ReadonlyMap<string, TaskEntity>,
): TaskTimeEntryEntity[] => entries.map((entry) => {
  const task = taskById.get(entry.task_id);
  if (!task) {
    return entry;
  }

  if (entry.task_title === task.title && entry.initiative_id === task.initiative_id) {
    return entry;
  }

  return {
    ...entry,
    task_title: task.title,
    initiative_id: task.initiative_id,
  };
});

export const toDateInput = (value: string | null): string => (value ? value.slice(0, 10) : '');

export const toDateTimeLocal = (value: string): string => {
  const date = new Date(value);
  return `${formatLocalDateKey(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

export const fromDateTimeLocal = (value: string): string => {
  const [datePart, timePart = '00:00'] = value.split('T');
  const baseDate = parseLocalDateKey(datePart);
  const [hours, minutes] = timePart.split(':').map(Number);
  baseDate.setHours(hours || 0, minutes || 0, 0, 0);
  return formatLocalDateTime(baseDate);
};

export const padHour = (value: number): string => String(value).padStart(2, '0');

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const roundMinutesToStep = (minutes: number): number =>
  Math.round(minutes / MINUTES_STEP) * MINUTES_STEP;

export const floorMinutesToStep = (minutes: number): number =>
  Math.floor(minutes / MINUTES_STEP) * MINUTES_STEP;

export const ceilMinutesToStep = (minutes: number): number =>
  Math.ceil(minutes / MINUTES_STEP) * MINUTES_STEP;

export const setDateMinutes = (day: Date, totalMinutes: number): Date => {
  const next = new Date(day);
  const safeMinutes = clamp(totalMinutes, 0, 24 * 60 - MINUTES_STEP);
  next.setHours(Math.floor(safeMinutes / 60), safeMinutes % 60, 0, 0);
  return next;
};

export const getDateMinutes = (value: Date): number =>
  value.getHours() * 60 + value.getMinutes();

export const getItemDayKey = (value: string): string =>
  formatLocalDateKey(new Date(value));

export const getNowMarker = (day: Date, hourHeight: number): { isToday: boolean; top: number; label: string } => {
  const now = new Date();
  const isToday = formatLocalDateKey(day) === formatLocalDateKey(now);
  return {
    isToday,
    top: (getDateMinutes(now) / 60) * hourHeight,
    label: `${padHour(now.getHours())}:${padHour(now.getMinutes())}`,
  };
};

export const getEventPresentation = (event: EventEntity) => {
  const type = getEventTypeConfig(event);
  return {
    typeId: type.id,
    typeLabel: type.label,
    icon: (size = 14) => getEventTypeIcon(event, size),
  };
};

export const getTimedItemRange = (
  item: EventEntity | TaskScheduleBlockEntity | TaskTimeEntryEntity,
  kind: TimedRenderableItem['kind'],
  dragInteraction: CalendarDragInteractionState,
): { startsAt: string; endsAt: string } => {
  if (dragInteraction && dragInteraction.itemId === item.id && dragInteraction.itemType === kind) {
    return {
      startsAt: dragInteraction.currentStartsAt,
      endsAt: dragInteraction.currentEndsAt,
    };
  }

  if (kind === 'event') {
    return { startsAt: (item as EventEntity).starts_at, endsAt: (item as EventEntity).ends_at };
  }
  if (kind === 'block') {
    return { startsAt: (item as TaskScheduleBlockEntity).starts_at, endsAt: (item as TaskScheduleBlockEntity).ends_at };
  }
  return {
    startsAt: (item as TaskTimeEntryEntity).started_at,
    endsAt: (item as TaskTimeEntryEntity).ended_at ?? formatLocalDateTime(new Date()),
  };
};

export const segmentTimedItemForDay = (
  item: TimedRenderableItem,
  day: Date,
): TimedRenderableItem | null => {
  const originalStart = new Date(item.startsAt);
  const originalEnd = new Date(item.endsAt);
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  const nextDayStart = new Date(dayStart);
  nextDayStart.setDate(nextDayStart.getDate() + 1);

  if (originalEnd <= dayStart || originalStart >= nextDayStart) {
    return null;
  }

  const clippedStart = originalStart > dayStart ? originalStart : dayStart;
  const clippedEnd = originalEnd < nextDayStart ? originalEnd : nextDayStart;

  return {
    ...item,
    startsAt: clippedStart.toISOString(),
    endsAt: clippedEnd.toISOString(),
  };
};

export const buildTimedLayouts = (items: TimedRenderableItem[], hourHeight: number): TimedItemLayout[] => {
  const withPosition = items
    .map((item) => {
      const startsAt = new Date(item.startsAt);
      const endsAt = new Date(item.endsAt);
      const startMinutes = getDateMinutes(startsAt);
      const spansMultipleDays = formatLocalDateKey(startsAt) !== formatLocalDateKey(endsAt);
      const rawEndMinutes = spansMultipleDays ? 24 * 60 : getDateMinutes(endsAt);
      const endMinutes = Math.max(startMinutes + MIN_ITEM_MINUTES, rawEndMinutes);
      return {
        ...item,
        startMinutes,
        endMinutes,
        top: (startMinutes / 60) * hourHeight,
        height: Math.max(30, ((endMinutes - startMinutes) / 60) * hourHeight),
      };
    })
    .sort((left, right) => {
      if (left.startMinutes !== right.startMinutes) {
        return left.startMinutes - right.startMinutes;
      }
      return left.endMinutes - right.endMinutes;
    });

  const layouts: TimedItemLayout[] = [];
  const active: Array<{ endMinutes: number; columnIndex: number }> = [];

  withPosition.forEach((item) => {
    for (let index = active.length - 1; index >= 0; index -= 1) {
      if (active[index].endMinutes <= item.startMinutes) {
        active.splice(index, 1);
      }
    }

    let columnIndex = 0;
    while (active.some((entry) => entry.columnIndex === columnIndex)) {
      columnIndex += 1;
    }

    active.push({ endMinutes: item.endMinutes, columnIndex });
    layouts.push({
      ...item,
      columnIndex,
      columnCount: 1,
    });
  });

  return layouts.map((layout) => {
    const overlapCount = layouts.reduce((count, other) => {
      const overlaps = other.startMinutes < layout.endMinutes && other.endMinutes > layout.startMinutes;
      return overlaps ? count + 1 : count;
    }, 0);
    return {
      ...layout,
      columnCount: Math.max(1, overlapCount),
    };
  });
};

export const getDragPreviewMetrics = (
  dragInteraction: CalendarDragInteractionState,
  hourHeight: number,
): { dayKey: string; top: number; height: number } | null => {
  if (!dragInteraction) {
    return null;
  }

  const startsAt = new Date(dragInteraction.currentStartsAt);
  const endsAt = new Date(dragInteraction.currentEndsAt);
  const startMinutes = getDateMinutes(startsAt);
  const durationMinutes = Math.max(
    MIN_ITEM_MINUTES,
    Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
  );

  return {
    dayKey: formatLocalDateKey(startsAt),
    top: (startMinutes / 60) * hourHeight,
    height: Math.max(30, (durationMinutes / 60) * hourHeight),
  };
};
