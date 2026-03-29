import type { CalendarRangeSnapshot, CalendarView } from '../../types/temporal';
import type { CalendarWidgetConfig } from '../../types/widget';

export const CALENDAR_VIEW_PRESETS: Record<CalendarView, { w: number; h: number }> = {
  day: { w: 520, h: 760 },
  three_day: { w: 860, h: 760 },
  week: { w: 1180, h: 820 },
  month: { w: 1180, h: 860 },
};

const startOfDay = (value: Date): Date => new Date(value.getFullYear(), value.getMonth(), value.getDate());

export const getFocusDate = (focusDate: string | null): Date => {
  if (!focusDate) {
    return startOfDay(new Date());
  }
  const parsed = new Date(focusDate);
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
    from: rangeStart.toISOString(),
    to: rangeEnd.toISOString(),
  };
};

export const createCalendarDays = (view: CalendarView, focusDate: string | null, showWeekends: boolean): Date[] => {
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

  return nextDate.toISOString().slice(0, 10);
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
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  };
};

export const snapshotHasLayer = (config: CalendarWidgetConfig, layer: 'events' | 'deadlines' | 'planned' | 'tracked'): boolean =>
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
