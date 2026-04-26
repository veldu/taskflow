import type { ReactNode } from 'react';
import type {
  CalendarRangeSnapshot,
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import { formatLocalDateKey } from './calendarUtils';
import { type EpicMilestone, getEventPresentation, getItemDayKey } from './calendarHelpers';

type CalendarMonthViewProps = {
  days: Date[];
  monthColumnCount: number;
  monthFocusDate: Date;
  isScrolling: boolean;
  visibleEvents: EventEntity[];
  visibleDeadlines: CalendarRangeSnapshot['deadlines'];
  visibleEpicMilestones: EpicMilestone[];
  visibleScheduleBlocks: TaskScheduleBlockEntity[];
  visibleTimeEntries: TaskTimeEntryEntity[];
  onOpenDay: (dayKey: string) => void;
  onOpenEpic: (initiativeId: string) => void;
};

type CalendarMonthDayItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  background: string;
  borderColor: string;
  borderStyle: 'solid' | 'dashed';
  color: string;
  onClick?: () => void;
};

export const CalendarMonthView = ({
  days,
  monthColumnCount,
  monthFocusDate,
  isScrolling,
  visibleEvents,
  visibleDeadlines,
  visibleEpicMilestones,
  visibleScheduleBlocks,
  visibleTimeEntries,
  onOpenDay,
  onOpenEpic,
}: CalendarMonthViewProps) => (
  <div
    className={`calendar-scrollbar grid min-h-0 flex-1 overflow-auto rounded-[1.5rem] border ${isScrolling ? 'is-scrolling' : ''}`}
    style={{
      gridTemplateColumns: `repeat(${monthColumnCount}, minmax(0, 1fr))`,
      borderColor: 'var(--surface-border)',
      background: 'linear-gradient(180deg, var(--surface-1), var(--surface-2))',
    }}
  >
    {days.map((day) => {
      const dayKey = formatLocalDateKey(day);
      const dayItems: CalendarMonthDayItem[] = [
        ...visibleEvents
          .filter((item) => getItemDayKey(item.starts_at) === dayKey)
          .map((item) => ({
            key: `event-${item.id}`,
            label: item.title,
            icon: getEventPresentation(item).icon(12),
            background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
            borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.28)',
            borderStyle: 'solid' as const,
            color: 'var(--text-primary)',
          })),
        ...visibleScheduleBlocks
          .filter((item) => getItemDayKey(item.starts_at) === dayKey)
          .map((item) => ({
            key: `block-${item.id}`,
            label: item.task_title,
            background: 'rgba(245,158,11,0.08)',
            borderColor: 'rgba(245,158,11,0.3)',
            borderStyle: 'dashed' as const,
            color: 'var(--text-primary)',
          })),
        ...visibleTimeEntries
          .filter((item) => getItemDayKey(item.started_at) === dayKey)
          .map((item) => ({
            key: `time-${item.id}`,
            label: item.task_title,
            background: 'rgba(16,185,129,0.12)',
            borderColor: 'rgba(16,185,129,0.24)',
            borderStyle: 'solid' as const,
            color: 'var(--text-primary)',
          })),
        ...visibleDeadlines
          .filter((item) => item.due_date === dayKey)
          .map((item) => ({
            key: `deadline-${item.id}`,
            label: item.task_title,
            background: item.completed ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.14)',
            borderColor: item.completed ? 'rgba(16,185,129,0.24)' : 'rgba(239,68,68,0.32)',
            borderStyle: 'solid' as const,
            color: 'var(--text-primary)',
          })),
        ...visibleEpicMilestones
          .filter((item) => item.targetDate === dayKey)
          .map((item) => ({
            key: `epic-${item.id}`,
            label: item.title,
            background: `${item.color}16`,
            borderColor: `${item.color}55`,
            borderStyle: 'solid' as const,
            color: item.color,
            onClick: () => onOpenEpic(item.initiativeId),
          })),
      ];
      const isToday = dayKey === formatLocalDateKey(new Date());
      const isCurrentMonth = day.getMonth() === monthFocusDate.getMonth() && day.getFullYear() === monthFocusDate.getFullYear();

      return (
        <div
          key={dayKey}
          role="button"
          tabIndex={0}
          onClick={() => onOpenDay(dayKey)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onOpenDay(dayKey);
            }
          }}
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
                color: isCurrentMonth ? 'var(--text-primary)' : 'var(--text-secondary)',
                background: isToday ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)' : 'transparent',
                border: isToday ? '1px solid rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.34)' : '1px solid transparent',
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
              <button
                key={item.key}
                type="button"
                onClick={(event) => {
                  if (!('onClick' in item) || typeof item.onClick !== 'function') {
                    return;
                  }
                  event.stopPropagation();
                  item.onClick();
                }}
                className="flex items-center gap-1.5 truncate rounded-lg border px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                style={{
                  borderColor: item.borderColor,
                  borderStyle: item.borderStyle,
                  background: item.background,
                  color: item.color,
                }}
              >
                {'icon' in item && item.icon ? (
                  <span className="inline-flex shrink-0 items-center justify-center">
                    {item.icon}
                  </span>
                ) : null}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
            {dayItems.length > 4 ? (
              <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                +{dayItems.length - 4} more
              </div>
            ) : null}
          </div>
        </div>
      );
    })}
  </div>
);
