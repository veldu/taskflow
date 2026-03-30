import { useEffect, useRef, useState } from 'react';
import type { Dispatch, PointerEvent as ReactPointerEvent, RefObject, SetStateAction } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type {
  CalendarRangeSnapshot,
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import { formatLocalDateKey, formatLocalDateTime } from './calendarUtils';
import {
  buildTimedLayouts,
  floorMinutesToStep,
  getItemDayKey,
  getNowMarker,
  padHour,
  setDateMinutes,
} from './calendarHelpers';
import {
  ALL_DAY_LANE_HEIGHT,
  DAY_HEADER_HEIGHT,
  HOURS,
  HOUR_HEIGHT,
  TIMELINE_GUTTER_WIDTH,
} from './calendarConstants';
import type {
  CalendarDragInteractionState,
  CalendarEditorState,
  CalendarMovePointerDownPayload,
  TimedItemLayout,
} from './calendarTypes';

type CalendarTimedViewProps = {
  days: Date[];
  isScrolling: boolean;
  scrollbarCompensation: number;
  dragInteraction: CalendarDragInteractionState;
  visibleEvents: EventEntity[];
  visibleDeadlines: CalendarRangeSnapshot['deadlines'];
  visibleScheduleBlocks: TaskScheduleBlockEntity[];
  visibleTimeEntries: TaskTimeEntryEntity[];
  timedGridRef: RefObject<HTMLDivElement>;
  timedScrollViewportRef: RefObject<HTMLDivElement>;
  onScroll: () => void;
  onOpenCreateEditor: (itemType: 'event' | 'block' | 'time_entry', startsAt?: string, endsAt?: string, allDay?: boolean) => void;
  onEditorStateChange: Dispatch<SetStateAction<CalendarEditorState>>;
  onDragInteractionChange: Dispatch<SetStateAction<CalendarDragInteractionState>>;
  onMovePointerDown: (payload: CalendarMovePointerDownPayload) => void;
};

type CalendarTimedItemCardProps = {
  layout: TimedItemLayout;
  startsAt: Date;
  endsAt: Date;
  onEditorStateChange: Dispatch<SetStateAction<CalendarEditorState>>;
  onDragInteractionChange: Dispatch<SetStateAction<CalendarDragInteractionState>>;
  onMovePointerDown: (payload: CalendarMovePointerDownPayload) => void;
};

const CalendarTimedItemCard = ({
  layout,
  startsAt,
  endsAt,
  onEditorStateChange,
  onDragInteractionChange,
  onMovePointerDown,
}: CalendarTimedItemCardProps) => {
  const isClosedTimeEntry = layout.kind === 'time_entry'
    ? Boolean((layout.item as TaskTimeEntryEntity).ended_at)
    : false;
  const canAdjustRange = layout.kind !== 'time_entry' || isClosedTimeEntry;
  const cardLabel = layout.kind === 'event' ? 'Event' : layout.kind === 'block' ? 'Planned' : 'Tracked';
  const borderStyle = layout.kind === 'block' ? 'dashed' as const : 'solid' as const;
  const borderWidth = layout.kind === 'block' ? '1.5px' : '1px';
  const background = layout.kind === 'block'
    ? 'linear-gradient(180deg, rgba(245,158,11,0.12), rgba(15,23,42,0.6))'
    : `linear-gradient(180deg, ${layout.color.replace('0.82', '0.28')}, rgba(15,23,42,0.92))`;

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `calendar-${layout.kind}-${layout.id}`,
    disabled: !canAdjustRange,
    data: {
      itemId: layout.id,
      itemType: layout.kind,
      title: layout.title,
      startsAt: layout.startsAt,
      endsAt: layout.endsAt,
    },
  });
  const draggableItemType = canAdjustRange ? layout.kind : null;

  const handleMovePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!draggableItemType) {
      return;
    }

    const cardRect = event.currentTarget.getBoundingClientRect();
    const durationMinutes = Math.max(
      15,
      Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
    );
    const pointerOffsetY = Math.min(Math.max(event.clientY - cardRect.top, 0), cardRect.height);
    const pointerOffsetMinutes = cardRect.height > 0
      ? (pointerOffsetY / cardRect.height) * durationMinutes
      : 0;

    onMovePointerDown({
      clientX: event.clientX,
      clientY: event.clientY,
      itemId: layout.id,
      itemType: draggableItemType,
      pointerOffsetMinutes,
    });
  };

  return (
    <div
      ref={setNodeRef}
      className="group relative h-full rounded-[1rem] border shadow-[0_12px_30px_rgba(0,0,0,0.22)]"
      style={{
        borderColor: `${layout.color.replace('0.82', '0.95')}`,
        borderStyle,
        borderWidth,
        background,
        opacity: isDragging ? 0.24 : 1,
        boxShadow: '0 12px 30px rgba(0,0,0,0.22)',
      }}
    >
      {canAdjustRange ? (
        <button
          type="button"
          onPointerDownCapture={handleMovePointerDown}
          onClick={() => {
            if (layout.kind === 'event') {
              onEditorStateChange({ mode: 'edit', itemType: 'event', event: layout.item as EventEntity });
            } else if (layout.kind === 'block') {
              onEditorStateChange({ mode: 'edit', itemType: 'block', block: layout.item as TaskScheduleBlockEntity });
            } else {
              onEditorStateChange({ mode: 'edit', itemType: 'time_entry', entry: layout.item as TaskTimeEntryEntity });
            }
          }}
          className="flex h-full w-full flex-col rounded-[1rem] px-3 py-2 text-left"
          style={{ cursor: 'grab' }}
          {...listeners}
          {...attributes}
        >
          <div className="mb-1 flex items-center justify-end gap-2 text-white/75">
            <span className="text-[10px] font-black uppercase tracking-[0.12em]">
              {cardLabel}
            </span>
          </div>
          <div className="line-clamp-2 text-[12px] font-bold text-white">
            {layout.title}
          </div>
          <div className="mt-auto text-[10px] font-semibold text-white/80">
            {startsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' - '}
            {endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onEditorStateChange({ mode: 'edit', itemType: 'time_entry', entry: layout.item as TaskTimeEntryEntity })}
          className="flex h-full w-full flex-col rounded-[1rem] px-3 py-2 text-left"
        >
          <div className="text-[10px] font-black uppercase tracking-[0.16em] text-white/75">Tracked</div>
          <div className="mt-1 line-clamp-2 text-[12px] font-bold text-white">{layout.title}</div>
          <div className="mt-auto text-[10px] font-semibold text-white/80">
            {startsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' - '}
            {endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        </button>
      )}

      {canAdjustRange ? (
        <>
          <button
            type="button"
            aria-label="Resize start"
            onPointerDown={(event) => {
              if (!draggableItemType) {
                return;
              }
              event.stopPropagation();
              onDragInteractionChange({
                pointerId: event.pointerId,
                itemType: draggableItemType,
                itemId: layout.id,
                mode: 'resize_start',
                title: layout.title,
                originalStartsAt: layout.startsAt,
                originalEndsAt: layout.endsAt,
                currentStartsAt: layout.startsAt,
                currentEndsAt: layout.endsAt,
                pointerOffsetMinutes: 0,
              });
            }}
            className="absolute left-0 right-0 top-0 h-3 opacity-0"
            style={{ cursor: 'ns-resize' }}
          />
          <button
            type="button"
            aria-label="Resize end"
            onPointerDown={(event) => {
              if (!draggableItemType) {
                return;
              }
              event.stopPropagation();
              onDragInteractionChange({
                pointerId: event.pointerId,
                itemType: draggableItemType,
                itemId: layout.id,
                mode: 'resize_end',
                title: layout.title,
                originalStartsAt: layout.startsAt,
                originalEndsAt: layout.endsAt,
                currentStartsAt: layout.startsAt,
                currentEndsAt: layout.endsAt,
                pointerOffsetMinutes: 0,
              });
            }}
            className="absolute bottom-0 left-0 right-0 h-3 opacity-0"
            style={{ cursor: 'ns-resize' }}
          />
        </>
      ) : null}
    </div>
  );
};

export const CalendarTimedView = ({
  days,
  isScrolling,
  scrollbarCompensation,
  dragInteraction,
  visibleEvents,
  visibleDeadlines,
  visibleScheduleBlocks,
  visibleTimeEntries,
  timedGridRef,
  timedScrollViewportRef,
  onScroll,
  onOpenCreateEditor,
  onEditorStateChange,
  onDragInteractionChange,
  onMovePointerDown,
}: CalendarTimedViewProps) => {
  const [expandedDeadlineDayKey, setExpandedDeadlineDayKey] = useState<string | null>(null);
  const expandedDeadlineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!expandedDeadlineDayKey) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (expandedDeadlineRef.current?.contains(event.target as Node)) {
        return;
      }
      setExpandedDeadlineDayKey(null);
    };

    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [expandedDeadlineDayKey]);

  return (
    <>
      <div
        className="min-h-0 flex flex-1 flex-col overflow-hidden rounded-[1.5rem] border"
        style={{
          borderColor: 'var(--surface-border)',
          background: 'linear-gradient(180deg, var(--surface-1), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.05))',
        }}
      >
        <div
          className="grid"
          style={{
            gridTemplateColumns: `${TIMELINE_GUTTER_WIDTH}px repeat(${days.length}, minmax(0, 1fr))`,
            paddingRight: scrollbarCompensation,
          }}
        >
          <div className="border-r border-[rgba(255,255,255,0.06)]" style={{ height: DAY_HEADER_HEIGHT }} />
          {days.map((day) => {
            const dayKey = formatLocalDateKey(day);
            const isToday = dayKey === formatLocalDateKey(new Date());

            return (
              <div
                key={`${dayKey}-header`}
                className="flex flex-col border-r border-[rgba(255,255,255,0.06)] px-3 py-2"
                style={{
                  height: DAY_HEADER_HEIGHT,
                  background: isToday ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)' : 'transparent',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                      {day.toLocaleDateString(undefined, { weekday: 'short' })}
                    </p>
                    <p className="mt-1 text-[15px] font-bold text-[var(--text-primary)]">
                      {day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </p>
                  </div>
                  {isToday ? (
                    <span
                      className="rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-white"
                      style={{ background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9)' }}
                    >
                      Today
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}

          <div
            className="border-r border-t border-[rgba(255,255,255,0.06)] px-3 py-3"
            style={{ height: ALL_DAY_LANE_HEIGHT }}
          >
            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">All day</span>
          </div>
          {days.map((day) => {
            const dayKey = formatLocalDateKey(day);
            const dayDeadlines = visibleDeadlines.filter((deadline) => deadline.due_date === dayKey);
            const deadlineItems = dayDeadlines.map((deadline) => ({
              key: `deadline-${deadline.id}`,
              label: deadline.task_title,
              background: deadline.completed ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.14)',
              borderColor: deadline.completed ? 'rgba(16,185,129,0.28)' : 'rgba(239,68,68,0.34)',
              borderStyle: 'solid' as const,
              color: deadline.completed ? 'var(--text-primary)' : 'rgb(254,202,202)',
            }));
            const allDayItems = [
              ...visibleEvents
                .filter((event) => getItemDayKey(event.starts_at) === dayKey && event.all_day)
                .map((event) => ({
                  key: `event-${event.id}`,
                  label: event.title,
                  onClick: () => onEditorStateChange({ mode: 'edit', itemType: 'event', event }),
                  background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)',
                  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.26)',
                  borderStyle: 'solid' as const,
                })),
              ...visibleScheduleBlocks
                .filter((block) => getItemDayKey(block.starts_at) === dayKey && block.all_day)
                .map((block) => ({
                  key: `block-${block.id}`,
                  label: block.task_title,
                  onClick: () => onEditorStateChange({ mode: 'edit', itemType: 'block', block }),
                  background: 'rgba(245,158,11,0.1)',
                  borderColor: 'rgba(245,158,11,0.34)',
                  borderStyle: 'dashed' as const,
                })),
            ];
            const allDayLaneItems = [...deadlineItems, ...allDayItems];
            const laneItems = allDayLaneItems.slice(0, 2);
            const hiddenItemCount = Math.max(0, allDayLaneItems.length - laneItems.length);

            return (
              <div
                key={`${dayKey}-all-day`}
                className="relative border-r border-t border-[rgba(255,255,255,0.06)] px-2 py-2"
                style={{ height: ALL_DAY_LANE_HEIGHT }}
              >
                <div className="flex h-full flex-wrap content-start items-start gap-1.5 overflow-hidden pr-10 pt-0.5">
                  {laneItems.length > 0 ? laneItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={'onClick' in item ? item.onClick : undefined}
                      className="max-w-full truncate rounded-full border px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]"
                      style={{
                        borderColor: item.borderColor,
                        borderStyle: item.borderStyle,
                        background: item.background,
                        color: item.color ?? 'var(--text-primary)',
                      }}
                    >
                      {item.label}
                    </button>
                  )) : null}
                  {allDayItems.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => onOpenCreateEditor('block', `${dayKey}T00:00:00.000Z`, `${dayKey}T23:59:00.000Z`, true)}
                      aria-label={`Add all-day item for ${dayKey}`}
                      className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-black text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      style={{
                        borderColor: 'rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.04)',
                      }}
                    >
                      +
                    </button>
                  ) : null}
                  {hiddenItemCount > 0 ? (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setExpandedDeadlineDayKey((current) => current === dayKey ? null : dayKey);
                      }}
                      aria-label={`Show ${hiddenItemCount} more all-day items for ${dayKey}`}
                      className="absolute bottom-1 right-1 z-20 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      style={{
                        borderColor: expandedDeadlineDayKey === dayKey ? 'rgba(239,68,68,0.34)' : 'rgba(255,255,255,0.12)',
                        background: expandedDeadlineDayKey === dayKey ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.05)',
                      }}
                    >
                      +{hiddenItemCount}
                    </button>
                  ) : null}
                </div>
                {expandedDeadlineDayKey === dayKey ? (
                  <div
                    ref={expandedDeadlineRef}
                    className="absolute left-2 right-2 top-[calc(100%+8px)] z-40 rounded-[1rem] border p-2 shadow-[0_22px_40px_rgba(0,0,0,0.16)]"
                    style={{
                      borderColor: 'rgba(239,68,68,0.24)',
                      background: 'transparent',
                    }}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                        All day
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedDeadlineDayKey(null)}
                        className="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                      >
                        Close
                      </button>
                    </div>
                    <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
                      {allDayLaneItems.map((item) => (
                        <button
                          key={`expanded-${item.key}`}
                          type="button"
                          onClick={'onClick' in item ? item.onClick : undefined}
                          className="truncate rounded-xl border px-2 py-1.5 text-[11px] font-semibold"
                          style={{
                            borderColor: item.borderColor,
                            borderStyle: item.borderStyle,
                            background: item.background,
                            color: item.color ?? 'var(--text-primary)',
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div
          ref={timedScrollViewportRef}
          className={`calendar-scrollbar min-h-0 flex-1 overflow-auto ${isScrolling ? 'is-scrolling' : ''}`}
          onScroll={onScroll}
        >
          <div
            ref={timedGridRef}
            className="grid"
            style={{ gridTemplateColumns: `${TIMELINE_GUTTER_WIDTH}px repeat(${days.length}, minmax(0, 1fr))` }}
          >
            <div className="border-r border-t border-[rgba(255,255,255,0.06)] bg-[rgba(255,255,255,0.02)]">
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="relative border-b border-[rgba(255,255,255,0.05)] px-3"
                  style={{ height: HOUR_HEIGHT }}
                >
                  <span
                    className="absolute left-3 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]"
                    style={{ top: 0, transform: 'translateY(-50%)' }}
                  >
                    {hour === 0 ? '00:00' : `${padHour(hour)}:00`}
                  </span>
                </div>
              ))}
            </div>

            {days.map((day) => {
              const dayKey = formatLocalDateKey(day);
              const previewDayKey = dragInteraction ? formatLocalDateKey(new Date(dragInteraction.currentStartsAt)) : null;
              const dayEvents = visibleEvents.filter((event) => getItemDayKey(event.starts_at) === dayKey && !event.all_day);
              const dayBlocks = visibleScheduleBlocks.filter((block) => getItemDayKey(block.starts_at) === dayKey && !block.all_day);
              const dayEntries = visibleTimeEntries.filter((entry) => getItemDayKey(entry.started_at) === dayKey);
              const nowMarker = getNowMarker(day);

              const timedItems = [
                ...dayEvents
                  .filter((event) => !(dragInteraction && dragInteraction.itemType === 'event' && dragInteraction.itemId === event.id))
                  .map((event) => ({
                    id: event.id,
                    kind: 'event' as const,
                    startsAt: event.starts_at,
                    endsAt: event.ends_at,
                    title: event.title,
                    color: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.82)',
                    item: event,
                  })),
                ...dayBlocks
                  .filter((block) => !(dragInteraction && dragInteraction.itemType === 'block' && dragInteraction.itemId === block.id))
                  .map((block) => ({
                    id: block.id,
                    kind: 'block' as const,
                    startsAt: block.starts_at,
                    endsAt: block.ends_at,
                    title: block.task_title,
                    color: 'rgba(245,158,11,0.82)',
                    item: block,
                  })),
                ...dayEntries
                  .filter((entry) => !(dragInteraction && dragInteraction.itemType === 'time_entry' && dragInteraction.itemId === entry.id))
                  .map((entry) => ({
                  id: entry.id,
                  kind: 'time_entry' as const,
                  startsAt: entry.started_at,
                  endsAt: entry.ended_at ?? formatLocalDateTime(new Date()),
                  title: entry.task_title,
                  color: 'rgba(16,185,129,0.82)',
                  item: entry,
                  })),
              ];

              const previewItem = dragInteraction && previewDayKey === dayKey
                ? {
                  id: `preview-${dragInteraction.itemType}-${dragInteraction.itemId}`,
                  kind: dragInteraction.itemType,
                  startsAt: dragInteraction.currentStartsAt,
                  endsAt: dragInteraction.currentEndsAt,
                  title: dragInteraction.title,
                  color: dragInteraction.itemType === 'event'
                    ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.82)'
                    : dragInteraction.itemType === 'block'
                      ? 'rgba(245,158,11,0.82)'
                      : 'rgba(16,185,129,0.82)',
                  item: {} as EventEntity,
                }
                : null;

              const timedLayouts = buildTimedLayouts(
                previewItem ? [...timedItems, previewItem] : timedItems,
              );
              const dragPreviewLayout = previewItem
                ? timedLayouts.find((layout) => layout.id === previewItem.id) ?? null
                : null;
              const committedLayouts = previewItem
                ? timedLayouts.filter((layout) => layout.id !== previewItem.id)
                : timedLayouts;

              return (
                <div
                  key={`${dayKey}-column`}
                  className="relative border-r border-t border-[rgba(255,255,255,0.06)]"
                  style={{
                    height: HOURS.length * HOUR_HEIGHT,
                    background: nowMarker.isToday ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.05)' : 'transparent',
                  }}
                  onDoubleClick={(event) => {
                    const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
                    const offsetY = event.clientY - rect.top;
                    const minutes = floorMinutesToStep((offsetY / HOUR_HEIGHT) * 60);
                    const startsAt = setDateMinutes(day, minutes);
                    const endsAt = new Date(startsAt);
                    endsAt.setMinutes(endsAt.getMinutes() + 60);
                    onOpenCreateEditor('event', formatLocalDateTime(startsAt), formatLocalDateTime(endsAt), false);
                  }}
                >
                  {HOURS.map((hour) => (
                    <div key={hour} className="relative border-b border-[rgba(255,255,255,0.08)]" style={{ height: HOUR_HEIGHT }}>
                      <div
                        className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[rgba(255,255,255,0.06)]"
                        style={{ top: HOUR_HEIGHT / 2 }}
                      />
                    </div>
                  ))}
                  {nowMarker.isToday ? (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-10"
                      style={{ top: nowMarker.top }}
                    >
                      <div
                        className="absolute -left-1 top-[-4px] h-2 w-2 rounded-full"
                        style={{ background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.95)' }}
                      />
                      <div
                        className="h-[2px] w-full"
                        style={{ background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.95)' }}
                      />
                    </div>
                  ) : null}

                  {dragPreviewLayout ? (
                    <div
                      className="pointer-events-none absolute z-30"
                      style={{
                        top: dragPreviewLayout.top,
                        left: `calc(${dragPreviewLayout.columnIndex * (100 / dragPreviewLayout.columnCount)}% + 6px)`,
                        width: `calc(${100 / dragPreviewLayout.columnCount}% - 12px)`,
                        height: dragPreviewLayout.height,
                      }}
                    >
                        <div
                          className="flex h-full flex-col rounded-[1rem] border-2 px-3 py-2 text-left shadow-[0_18px_38px_rgba(0,0,0,0.24)]"
                          style={{
                            borderColor: dragPreviewLayout.color.replace('0.82', '0.98'),
                            borderStyle: dragPreviewLayout.kind === 'block' ? 'dashed' : 'solid',
                            background: dragPreviewLayout.kind === 'block'
                              ? 'linear-gradient(180deg, rgba(245,158,11,0.16), rgba(15,23,42,0.72))'
                              : `linear-gradient(180deg, ${dragPreviewLayout.color.replace('0.82', '0.34')}, rgba(15,23,42,0.94))`,
                          boxShadow: '0 0 0 2px rgba(255,255,255,0.12), 0 18px 38px rgba(0,0,0,0.24)',
                        }}
                      >
                        <div className="mb-1 flex items-center justify-end gap-2 text-white/75">
                          <span className="text-[10px] font-black uppercase tracking-[0.12em]">
                            {dragPreviewLayout.kind === 'event'
                              ? 'Event'
                              : dragPreviewLayout.kind === 'block'
                                ? 'Planned'
                                : 'Tracked'}
                          </span>
                        </div>
                        <div className="line-clamp-2 text-[12px] font-bold text-white">
                          {dragPreviewLayout.title}
                        </div>
                        <div className="mt-auto text-[10px] font-semibold text-white/80">
                          {new Date(dragPreviewLayout.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {' - '}
                          {new Date(dragPreviewLayout.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {committedLayouts.map((layout) => {
                    const startsAt = new Date(layout.startsAt);
                    const endsAt = new Date(layout.endsAt);
                    const horizontalGap = 6;
                    const widthPercent = 100 / layout.columnCount;
                    const leftCalc = `calc(${layout.columnIndex * widthPercent}% + ${horizontalGap}px)`;
                    const widthCalc = `calc(${widthPercent}% - ${horizontalGap * 2}px)`;

                    return (
                      <div
                        key={`${layout.kind}-${layout.id}`}
                        className="absolute z-20"
                        style={{
                          top: layout.top,
                          left: leftCalc,
                          width: widthCalc,
                          height: layout.height,
                        }}
                      >
                        <div
                          className="group relative h-full rounded-[1rem] border shadow-[0_12px_30px_rgba(0,0,0,0.22)]"
                          style={{
                            borderColor: `${layout.color.replace('0.82', '0.95')}`,
                            borderStyle: layout.kind === 'block' ? 'dashed' : 'solid',
                            borderWidth: layout.kind === 'block' ? '1.5px' : '1px',
                            background: layout.kind === 'block'
                              ? 'linear-gradient(180deg, rgba(245,158,11,0.12), rgba(15,23,42,0.6))'
                              : `linear-gradient(180deg, ${layout.color.replace('0.82', '0.28')}, rgba(15,23,42,0.92))`,
                            opacity: 1,
                            boxShadow: '0 12px 30px rgba(0,0,0,0.22)',
                          }}
                        >
                          <CalendarTimedItemCard
                            layout={layout}
                            startsAt={startsAt}
                            endsAt={endsAt}
                            onEditorStateChange={onEditorStateChange}
                            onDragInteractionChange={onDragInteractionChange}
                            onMovePointerDown={onMovePointerDown}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
};
