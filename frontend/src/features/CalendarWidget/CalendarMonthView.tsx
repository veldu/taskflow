import type {
  CalendarRangeSnapshot,
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import { formatLocalDateKey } from './calendarUtils';
import { getItemDayKey } from './calendarHelpers';

type CalendarMonthViewProps = {
  days: Date[];
  monthColumnCount: number;
  monthFocusDate: Date;
  isScrolling: boolean;
  visibleEvents: EventEntity[];
  visibleDeadlines: CalendarRangeSnapshot['deadlines'];
  visibleScheduleBlocks: TaskScheduleBlockEntity[];
  visibleTimeEntries: TaskTimeEntryEntity[];
  onOpenDay: (dayKey: string) => void;
};

export const CalendarMonthView = ({
  days,
  monthColumnCount,
  monthFocusDate,
  isScrolling,
  visibleEvents,
  visibleDeadlines,
  visibleScheduleBlocks,
  visibleTimeEntries,
  onOpenDay,
}: CalendarMonthViewProps) => (
  <div
    className={`calendar-scrollbar grid min-h-0 flex-1 overflow-auto rounded-[1.5rem] border ${isScrolling ? 'is-scrolling' : ''}`}
    style={{
      gridTemplateColumns: `repeat(${monthColumnCount}, minmax(0, 1fr))`,
      borderColor: 'var(--surface-border)',
      background: 'linear-gradient(180deg, var(--surface-1), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.04))',
    }}
  >
    {days.map((day) => {
      const dayKey = formatLocalDateKey(day);
      const dayItems = [
        ...visibleEvents
          .filter((item) => getItemDayKey(item.starts_at) === dayKey)
          .map((item) => ({ key: `event-${item.id}`, label: item.title, tone: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)' })),
        ...visibleScheduleBlocks
          .filter((item) => getItemDayKey(item.starts_at) === dayKey)
          .map((item) => ({ key: `block-${item.id}`, label: item.task_title, tone: 'rgba(245,158,11,0.12)' })),
        ...visibleTimeEntries
          .filter((item) => getItemDayKey(item.started_at) === dayKey)
          .map((item) => ({ key: `time-${item.id}`, label: item.task_title, tone: 'rgba(16,185,129,0.12)' })),
        ...visibleDeadlines
          .filter((item) => item.due_date === dayKey)
          .map((item) => ({ key: `deadline-${item.id}`, label: `Deadline · ${item.task_title}`, tone: 'rgba(239,68,68,0.14)' })),
      ];
      const isToday = dayKey === formatLocalDateKey(new Date());
      const isCurrentMonth = day.getMonth() === monthFocusDate.getMonth() && day.getFullYear() === monthFocusDate.getFullYear();

      return (
        <button
          key={dayKey}
          type="button"
          onClick={() => onOpenDay(dayKey)}
          className="min-h-[9.5rem] border-b border-r p-3 text-left"
          style={{
            borderColor: 'rgba(255,255,255,0.06)',
            background: isCurrentMonth ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.015)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-black"
              style={{
                color: isToday ? 'white' : isCurrentMonth ? 'var(--text-primary)' : 'var(--text-secondary)',
                background: isToday ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.88)' : 'transparent',
              }}
            >
              {day.getDate()}
            </span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              {day.toLocaleDateString(undefined, { weekday: 'short' })}
            </span>
          </div>

          <div className="mt-3 space-y-1.5">
            {dayItems.slice(0, 4).map((item) => (
              <div
                key={item.key}
                className="truncate rounded-lg border px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                style={{ borderColor: 'rgba(255,255,255,0.06)', background: item.tone }}
              >
                {item.label}
              </div>
            ))}
            {dayItems.length > 4 ? (
              <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                +{dayItems.length - 4} more
              </div>
            ) : null}
          </div>
        </button>
      );
    })}
  </div>
);
