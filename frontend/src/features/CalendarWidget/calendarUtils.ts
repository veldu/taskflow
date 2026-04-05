import type {
  CalendarRangeSnapshot,
  CalendarView,
  CalendarVisibleLayer,
  DeadlineEntity,
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import type { CalendarWidgetConfig } from '../../types/widget';

export const CALENDAR_VIEW_PRESETS: Record<CalendarView, { w: number; h: number }> = {
  day: { w: 520, h: 760 },
  three_day: { w: 860, h: 760 },
  week: { w: 1180, h: 820 },
  month: { w: 1180, h: 860 },
};

const startOfDay = (value: Date): Date => new Date(value.getFullYear(), value.getMonth(), value.getDate());
const pad = (value: number): string => String(value).padStart(2, '0');

export const formatLocalDateKey = (value: Date): string => (
  `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
);

export const formatLocalDateTime = (value: Date): string => (
  `${formatLocalDateKey(value)}T${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`
);

export const parseLocalDateKey = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) {
    return startOfDay(new Date());
  }
  return new Date(year, month - 1, day);
};

export const getFocusDate = (focusDate: string | null): Date => {
  if (!focusDate) {
    return startOfDay(new Date());
  }
  const parsed = parseLocalDateKey(focusDate);
  if (Number.isNaN(parsed.getTime())) {
    return startOfDay(new Date());
  }
  return startOfDay(parsed);
};

export const getCalendarRange = (view: CalendarView, focusDate: string | null): { from: string; to: string } => {
  const focus = getFocusDate(focusDate);
  const rangeStart = startOfDay(focus);
  const rangeEnd = startOfDay(focus);

  if (view === 'day') {
    rangeEnd.setDate(rangeEnd.getDate() + 1);
  } else if (view === 'three_day') {
    rangeEnd.setDate(rangeEnd.getDate() + 3);
  } else if (view === 'week') {
    const day = rangeStart.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    rangeStart.setDate(rangeStart.getDate() + diffToMonday);
    rangeEnd.setTime(rangeStart.getTime());
    rangeEnd.setDate(rangeStart.getDate() + 7);
  } else {
    rangeStart.setDate(1);
    rangeEnd.setTime(rangeStart.getTime());
    rangeEnd.setMonth(rangeStart.getMonth() + 1);
  }

  return {
    from: formatLocalDateTime(rangeStart),
    to: formatLocalDateTime(rangeEnd),
  };
};

export const createCalendarDays = (view: CalendarView, focusDate: string | null, showWeekends: boolean): Date[] => {
  if (view === 'month') {
    const focus = getFocusDate(focusDate);
    const firstDay = startOfDay(new Date(focus.getFullYear(), focus.getMonth(), 1));
    const lastDay = startOfDay(new Date(focus.getFullYear(), focus.getMonth() + 1, 0));
    const start = startOfDay(new Date(firstDay));
    const end = startOfDay(new Date(lastDay));
    const startWeekday = start.getDay();
    const endWeekday = end.getDay();
    const diffToMonday = startWeekday === 0 ? -6 : 1 - startWeekday;
    const diffToSunday = endWeekday === 0 ? 0 : 7 - endWeekday;
    start.setDate(start.getDate() + diffToMonday);
    end.setDate(end.getDate() + diffToSunday + 1);

    const monthDays: Date[] = [];
    const cursor = new Date(start);
    while (cursor < end) {
      if (showWeekends || ![0, 6].includes(cursor.getDay())) {
        monthDays.push(new Date(cursor));
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return monthDays;
  }

  const { from, to } = getCalendarRange(view, focusDate);
  const current = startOfDay(new Date(from));
  const end = startOfDay(new Date(to));
  const days: Date[] = [];

  while (current < end) {
    if (showWeekends || ![0, 6].includes(current.getDay())) {
      days.push(new Date(current));
    }
    current.setDate(current.getDate() + 1);
  }

  return days;
};

export const shiftFocusDate = (view: CalendarView, focusDate: string | null, direction: -1 | 1): string => {
  const nextDate = getFocusDate(focusDate);

  if (view === 'day') {
    nextDate.setDate(nextDate.getDate() + direction);
  } else if (view === 'three_day') {
    nextDate.setDate(nextDate.getDate() + (3 * direction));
  } else if (view === 'week') {
    nextDate.setDate(nextDate.getDate() + (7 * direction));
  } else {
    nextDate.setMonth(nextDate.getMonth() + direction);
  }

  return formatLocalDateKey(nextDate);
};

export const getCalendarTitle = (view: CalendarView, focusDate: string | null): string => {
  const { from, to } = getCalendarRange(view, focusDate);
  const start = new Date(from);
  const endExclusive = new Date(to);
  const end = new Date(endExclusive);
  end.setDate(end.getDate() - 1);

  if (view === 'day') {
    return start.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  if (view === 'month') {
    return start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  if (sameMonth) {
    return `${start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · ${start.getDate()}-${end.getDate()}`;
  }

  return `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`;
};

export const getDefaultCreateRange = (): { startsAt: string; endsAt: string } => {
  const now = new Date();
  const startsAt = new Date(now);
  startsAt.setMinutes(Math.ceil(startsAt.getMinutes() / 15) * 15, 0, 0);
  const endsAt = new Date(startsAt);
  endsAt.setHours(endsAt.getHours() + 1);
  return {
    startsAt: formatLocalDateTime(startsAt),
    endsAt: formatLocalDateTime(endsAt),
  };
};

export const snapshotHasLayer = (config: CalendarWidgetConfig, layer: CalendarVisibleLayer): boolean =>
  config.visibleLayers.includes(layer);

export const countVisibleItems = (snapshot: CalendarRangeSnapshot, config: CalendarWidgetConfig): number => {
  let count = 0;
  if (snapshotHasLayer(config, 'events')) {
    count += snapshot.events.length;
  }
  if (snapshotHasLayer(config, 'deadlines')) {
    count += snapshot.deadlines.length;
  }
  if (snapshotHasLayer(config, 'planned')) {
    count += snapshot.schedule_blocks.length;
  }
  if (snapshotHasLayer(config, 'tracked')) {
    count += snapshot.time_entries.length;
  }
  return count;
};

export const countVisibleCalendarItems = (
  config: CalendarWidgetConfig,
  visibleItems: {
    events: EventEntity[];
    deadlines: DeadlineEntity[];
    scheduleBlocks: TaskScheduleBlockEntity[];
    timeEntries: TaskTimeEntryEntity[];
  },
): number => {
  let count = 0;
  if (snapshotHasLayer(config, 'events')) {
    count += visibleItems.events.length;
  }
  if (snapshotHasLayer(config, 'deadlines')) {
    count += visibleItems.deadlines.length;
  }
  if (snapshotHasLayer(config, 'planned')) {
    count += visibleItems.scheduleBlocks.length;
  }
  if (snapshotHasLayer(config, 'tracked')) {
    count += visibleItems.timeEntries.length;
  }
  return count;
};
