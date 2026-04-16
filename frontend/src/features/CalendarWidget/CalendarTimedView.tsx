import { useEffect, useRef, useState } from 'react';
import type { Dispatch, PointerEvent as ReactPointerEvent, RefObject, SetStateAction } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { createPortal } from 'react-dom';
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
  getEventPresentation,
  getItemDayKey,
  getNowMarker,
  padHour,
  segmentTimedItemForDay,
  setDateMinutes,
  type EpicMilestone,
} from './calendarHelpers';
import {
  ALL_DAY_LANE_HEIGHT,
  DAY_HEADER_HEIGHT,
  HOURS,
  TIMELINE_GUTTER_WIDTH,
} from './calendarConstants';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import { useWorkspaceOverlayScale } from '../workspace/useWorkspaceOverlay';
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
  visibleEpicMilestones: EpicMilestone[];
  visibleScheduleBlocks: TaskScheduleBlockEntity[];
  visibleTimeEntries: TaskTimeEntryEntity[];
  hourHeight: number;
  timedGridRef: RefObject<HTMLDivElement | null>;
  timedScrollViewportRef: RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  onOpenCreateEditor: (itemType: 'event' | 'block' | 'time_entry', startsAt?: string, endsAt?: string, allDay?: boolean) => void;
  onOpenEpic: (initiativeId: string) => void;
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
  const eventPresentation = layout.kind === 'event'
    ? getEventPresentation(layout.item as EventEntity)
    : null;
  const canAdjustRange = layout.kind !== 'time_entry' || isClosedTimeEntry;
  const cardLabel = layout.kind === 'event' ? 'Event' : layout.kind === 'block' ? 'Planned' : 'Tracked';
  const borderStyle = layout.kind === 'block' ? 'dashed' as const : 'solid' as const;
  const borderWidth = layout.kind === 'block' ? '1.5px' : '1px';
  const borderColor = layout.kind === 'event'
    ? 'var(--calendar-event-border)'
    : layout.kind === 'block'
      ? 'var(--calendar-planned-border)'
      : 'var(--calendar-tracked-border)';
  const accentBackground = layout.kind === 'event'
    ? 'var(--calendar-event-bg)'
    : layout.kind === 'block'
      ? 'var(--calendar-planned-bg)'
      : 'var(--calendar-tracked-bg)';
  const background = accentBackground;
  const labelColor = layout.kind === 'event'
    ? 'var(--calendar-event-label)'
    : layout.kind === 'block'
      ? 'var(--calendar-planned-label)'
      : 'var(--calendar-tracked-label)';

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
      className={`group relative h-full overflow-hidden rounded-[0.95rem] border shadow-none ${layout.kind === 'block' ? 'border-dashed' : ''}`}
      style={{
        borderColor,
        borderStyle: layout.kind === 'block' ? undefined : borderStyle,
        borderWidth,
        background,
        opacity: isDragging ? 0.24 : 1,
      }}
    >
      <div
        className="pointer-events-none absolute inset-y-1.5 left-1.5 w-[3px] rounded-full"
        style={{ background: labelColor, opacity: layout.kind === 'block' ? 0.55 : 0.88 }}
      />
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
          className="flex h-full w-full flex-col rounded-[0.95rem] px-3.5 py-3 text-left"
          style={{ cursor: 'grab' }}
          {...listeners}
          {...attributes}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {eventPresentation ? (
                <span className="inline-flex shrink-0 items-center justify-center" style={{ color: labelColor }}>
                  {eventPresentation.icon(12)}
                </span>
              ) : null}
              <span
                className="text-[9px] font-extrabold uppercase tracking-wide"
                style={{ color: labelColor }}
              >
                {cardLabel}
              </span>
            </div>
          </div>
          <div className="line-clamp-3 text-[12px] font-bold leading-5 text-[var(--text-primary)]">
            {layout.title}
          </div>
          <div className="mt-auto pt-3 text-[11px] font-medium text-[var(--text-secondary)]">
            {startsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' - '}
            {endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onEditorStateChange({ mode: 'edit', itemType: 'time_entry', entry: layout.item as TaskTimeEntryEntity })}
          className="flex h-full w-full flex-col rounded-[0.95rem] px-3.5 py-3 text-left"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[9px] font-extrabold uppercase tracking-wide" style={{ color: labelColor }}>Tracked</span>
          </div>
          <div className="line-clamp-3 text-[12px] font-bold leading-5 text-[var(--text-primary)]">{layout.title}</div>
          <div className="mt-auto pt-3 text-[11px] font-medium text-[var(--text-secondary)]">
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
  visibleEpicMilestones,
  visibleScheduleBlocks,
  visibleTimeEntries,
  hourHeight,
  timedGridRef,
  timedScrollViewportRef,
  onScroll,
  onOpenCreateEditor,
  onOpenEpic,
  onEditorStateChange,
  onDragInteractionChange,
  onMovePointerDown,
}: CalendarTimedViewProps) => {
  const BASE_QUICK_CREATE_MENU_WIDTH = 200;
  const BASE_QUICK_CREATE_MENU_HEIGHT = 132;
  const overlayScale = useWorkspaceOverlayScale();
  const quickCreateMenuScale = Math.min(1, Math.max(0.72, overlayScale));
  const quickCreateMenuWidth = BASE_QUICK_CREATE_MENU_WIDTH * quickCreateMenuScale;
  const quickCreateMenuHeight = BASE_QUICK_CREATE_MENU_HEIGHT * quickCreateMenuScale;
  const [expandedDeadlineDayKey, setExpandedDeadlineDayKey] = useState<string | null>(null);
  const [quickCreateMenu, setQuickCreateMenu] = useState<{
    dayKey: string;
    clientX: number;
    clientY: number;
    startsAt: string;
    endsAt: string;
  } | null>(null);
  const expandedDeadlineRef = useRef<HTMLDivElement | null>(null);
  const quickCreateMenuRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!quickCreateMenu) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (quickCreateMenuRef.current?.contains(event.target as Node)) {
        return;
      }
      setQuickCreateMenu(null);
    };

    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [quickCreateMenu]);

  const quickCreateMenuViewportPosition = quickCreateMenu
    ? {
      left: Math.max(12, Math.min(window.innerWidth - quickCreateMenuWidth - 12, quickCreateMenu.clientX - (quickCreateMenuWidth / 2))),
      top: Math.max(12, Math.min(window.innerHeight - quickCreateMenuHeight - 12, quickCreateMenu.clientY - (16 * quickCreateMenuScale))),
    }
    : null;

  return (
    <>
      <div
        className="min-h-0 flex flex-1 flex-col overflow-hidden rounded-[1.5rem] border"
        style={{
          borderColor: 'var(--surface-border)',
          background: 'linear-gradient(180deg, var(--surface-1), var(--surface-2))',
        }}
      >
        <div
          className="grid"
          style={{
            gridTemplateColumns: `${TIMELINE_GUTTER_WIDTH}px repeat(${days.length}, minmax(0, 1fr))`,
            paddingRight: scrollbarCompensation,
          }}
        >
          <div className="border-r" style={{ height: DAY_HEADER_HEIGHT, borderColor: 'var(--surface-border)' }} />
          {days.map((day) => {
            const dayKey = formatLocalDateKey(day);
            const isToday = dayKey === formatLocalDateKey(new Date());

            return (
              <div
                key={`${dayKey}-header`}
                className="flex flex-col border-r px-3 py-2"
                style={{
                  height: DAY_HEADER_HEIGHT,
                  borderColor: 'var(--surface-border)',
                  background: isToday ? 'var(--surface-2)' : 'transparent',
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
                      className="rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
                      style={{
                        borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.34)',
                        background: 'var(--surface-3)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
                      }}
                    >
                      Today
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}

          <div
            className="border-b border-r border-t px-3 py-3"
            style={{ height: ALL_DAY_LANE_HEIGHT, borderColor: 'var(--surface-border)' }}
          >
            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">All day</span>
          </div>
          {days.map((day) => {
            const dayKey = formatLocalDateKey(day);
            const dayDeadlines = visibleDeadlines.filter((deadline) => deadline.due_date === dayKey);
            const dayEpicMilestones = visibleEpicMilestones.filter((epic) => epic.targetDate === dayKey);
            const deadlineItems = dayDeadlines.map((deadline) => ({
              key: `deadline-${deadline.id}`,
              kind: 'deadline' as const,
              label: deadline.task_title,
              background: deadline.completed ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.14)',
              borderColor: deadline.completed ? 'rgba(16,185,129,0.28)' : 'rgba(239,68,68,0.34)',
              borderStyle: 'solid' as const,
              color: 'var(--text-primary)',
            }));
            const epicItems = dayEpicMilestones.map((epic) => ({
              key: `epic-${epic.id}`,
              kind: 'epic' as const,
              label: epic.title,
              onClick: () => onOpenEpic(epic.initiativeId),
              background: `${epic.color}16`,
              borderColor: `${epic.color}55`,
              borderStyle: 'solid' as const,
              color: epic.color,
            }));
            const allDayItems = [
              ...visibleEvents
                .filter((event) => getItemDayKey(event.starts_at) === dayKey && event.all_day)
                .map((event) => ({
                  key: `event-${event.id}`,
                  kind: 'event' as const,
                  label: event.title,
                  onClick: () => onEditorStateChange({ mode: 'edit', itemType: 'event', event }),
                  background: 'var(--calendar-event-bg)',
                  borderColor: 'var(--calendar-event-border)',
                  borderStyle: 'solid' as const,
                  color: 'var(--text-primary)',
                })),
              ...visibleScheduleBlocks
                .filter((block) => getItemDayKey(block.starts_at) === dayKey && block.all_day)
                .map((block) => ({
                  key: `block-${block.id}`,
                  kind: 'block' as const,
                  label: block.task_title,
                  onClick: () => onEditorStateChange({ mode: 'edit', itemType: 'block', block }),
                  background: 'var(--calendar-planned-bg)',
                  borderColor: 'var(--calendar-planned-border)',
                  borderStyle: 'dashed' as const,
                  color: 'var(--text-primary)',
                })),
            ];
            const allDayLaneItems = [...epicItems, ...deadlineItems, ...allDayItems];
            const laneItems = allDayLaneItems.slice(0, 2);
            const hiddenItemCount = Math.max(0, allDayLaneItems.length - laneItems.length);

            return (
              <div
                key={`${dayKey}-all-day`}
                className="relative border-b border-r border-t px-2 py-2"
                style={{ height: ALL_DAY_LANE_HEIGHT, borderColor: 'var(--surface-border)' }}
              >
                <div className="flex h-full flex-wrap content-start items-start gap-1.5 overflow-hidden pr-10 pt-0.5">
                  {laneItems.length > 0 ? laneItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={'onClick' in item ? item.onClick : undefined}
                      className="inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]"
                      style={{
                        borderColor: item.borderColor,
                        borderStyle: item.borderStyle,
                        background: item.background,
                        color: item.color ?? 'var(--text-primary)',
                      }}
                      >
                      {item.kind === 'deadline' ? (
                        <span
                          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border text-[9px] font-black leading-none"
                          style={{ borderColor: item.borderColor, color: item.color ?? 'var(--text-primary)' }}
                        >
                          !
                        </span>
                      ) : item.kind === 'epic' ? (
                        <span
                          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border text-[9px] font-black leading-none"
                          style={{ borderColor: item.borderColor, color: item.color ?? 'var(--text-primary)' }}
                        >
                          ◇
                        </span>
                      ) : null}
                      {item.label}
                    </button>
                  )) : null}
                  {allDayItems.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => onOpenCreateEditor('block', `${dayKey}T00:00:00`, `${dayKey}T23:59:00`, true)}
                      aria-label={`Add all-day item for ${dayKey}`}
                      className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-black text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      style={{
                        borderColor: 'var(--surface-border)',
                        background: 'var(--surface-1)',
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
                        borderColor: expandedDeadlineDayKey === dayKey ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.34)' : 'var(--surface-border)',
                        background: expandedDeadlineDayKey === dayKey ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)' : 'var(--surface-1)',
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
                      borderColor: 'var(--surface-border)',
                      background: 'rgba(255,255,255,0.7)',
                      backdropFilter: 'blur(10px)',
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
                          className="inline-flex items-center gap-2 truncate rounded-xl border px-2 py-1.5 text-[11px] font-semibold"
                          style={{
                            borderColor: item.borderColor,
                            borderStyle: item.borderStyle,
                            background: item.background,
                            color: item.color ?? 'var(--text-primary)',
                          }}
                        >
                          {item.kind === 'deadline' ? (
                            <span
                              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-black leading-none"
                              style={{ borderColor: item.borderColor, color: item.color ?? 'var(--text-primary)' }}
                            >
                              !
                            </span>
                          ) : item.kind === 'epic' ? (
                            <span
                              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-black leading-none"
                              style={{ borderColor: item.borderColor, color: item.color ?? 'var(--text-primary)' }}
                            >
                              ◇
                            </span>
                          ) : null}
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
            <div
              className="border-r border-t bg-[rgba(255,255,255,0.02)]"
              style={{ borderColor: 'var(--surface-border)' }}
            >
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="relative border-b px-3"
                  style={{ height: hourHeight, borderColor: 'var(--surface-border)' }}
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
              const nowMarker = getNowMarker(day, hourHeight);
              const dayEvents = visibleEvents.filter((event) => !event.all_day);
              const dayBlocks = visibleScheduleBlocks.filter((block) => !block.all_day);
              const dayEntries = visibleTimeEntries;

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
                  }))
                  .map((item) => segmentTimedItemForDay(item, day))
                  .filter((item): item is NonNullable<typeof item> => item !== null),
                ...dayBlocks
                  .filter((block) => !(dragInteraction && dragInteraction.itemType === 'block' && dragInteraction.itemId === block.id))
                  .map((block) => ({
                    id: block.id,
                    kind: 'block' as const,
                    startsAt: block.starts_at,
                    endsAt: block.ends_at,
                    title: block.task_title,
                    color: 'var(--calendar-planned-label)',
                    item: block,
                  }))
                  .map((item) => segmentTimedItemForDay(item, day))
                  .filter((item): item is NonNullable<typeof item> => item !== null),
                ...dayEntries
                  .filter((entry) => !(dragInteraction && dragInteraction.itemType === 'time_entry' && dragInteraction.itemId === entry.id))
                  .map((entry) => ({
                    id: entry.id,
                    kind: 'time_entry' as const,
                    startsAt: entry.started_at,
                    endsAt: entry.ended_at ?? formatLocalDateTime(new Date()),
                    title: entry.task_title,
                    color: 'var(--calendar-tracked-label)',
                    item: entry,
                  }))
                  .map((item) => segmentTimedItemForDay(item, day))
                  .filter((item): item is NonNullable<typeof item> => item !== null),
              ];

              const previewItemBase = dragInteraction
                ? {
                  id: `preview-${dragInteraction.itemType}-${dragInteraction.itemId}`,
                  kind: dragInteraction.itemType,
                  startsAt: dragInteraction.currentStartsAt,
                  endsAt: dragInteraction.currentEndsAt,
                  title: dragInteraction.title,
                  color: dragInteraction.itemType === 'event'
                    ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.82)'
                    : dragInteraction.itemType === 'block'
                      ? 'var(--calendar-planned-label)'
                      : 'var(--calendar-tracked-label)',
                  item: {} as EventEntity,
                }
                : null;
              const previewItem = previewItemBase ? segmentTimedItemForDay(previewItemBase, day) : null;

              const timedLayouts = buildTimedLayouts(
                previewItem ? [...timedItems, previewItem] : timedItems,
                hourHeight,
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
                  className="relative border-r border-t"
                  style={{
                    borderColor: 'var(--surface-border)',
                    height: HOURS.length * hourHeight,
                    background: nowMarker.isToday ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.05)' : 'transparent',
                  }}
                  onDoubleClick={(event) => {
                    event.preventDefault();
                  }}
                >
                  {HOURS.map((hour) => (
                    <div key={hour} className="relative border-b" style={{ height: hourHeight, borderColor: 'var(--surface-border)' }}>
                      <div
                        className="pointer-events-none absolute inset-x-0 border-t border-dashed"
                        style={{ borderColor: 'rgba(127,127,127,0.22)', top: hourHeight / 2 }}
                      />
                    </div>
                  ))}
                  {nowMarker.isToday ? (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-40"
                      style={{ top: nowMarker.top }}
                    >
                      <div
                        className="absolute -left-[3.35rem] top-1/2 -translate-y-1/2 rounded-full px-2 py-0.5 text-[11px] font-black leading-none text-white"
                        style={{
                          background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))',
                          boxShadow: '0 0 0 2px rgba(255,255,255,0.9)',
                        }}
                      >
                        {nowMarker.label}
                      </div>
                      <div
                        className="absolute -left-[5px] top-1/2 h-[10px] w-[10px] -translate-y-1/2 rounded-full"
                        style={{
                          background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))',
                          boxShadow: '0 0 0 2px rgba(255,255,255,0.92)',
                        }}
                      />
                      <div
                        className="h-[1.5px] w-full"
                        style={{ background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }}
                      />
                    </div>
                  ) : null}

                  <button
                    type="button"
                    aria-label={`Create item around ${dayKey}`}
                    className="absolute inset-0 z-10 cursor-default bg-transparent"
                    onClick={(event) => {
                      const rect = (event.currentTarget as HTMLButtonElement).getBoundingClientRect();
                      const offsetY = event.clientY - rect.top;
                      const renderedHourHeight = rect.height / HOURS.length;
                      const minutes = floorMinutesToStep((offsetY / renderedHourHeight) * 60);
                      const startsAt = setDateMinutes(day, minutes);
                      const endsAt = new Date(startsAt);
                      endsAt.setMinutes(endsAt.getMinutes() + 60);
                      setQuickCreateMenu({
                        dayKey,
                        clientX: event.clientX,
                        clientY: event.clientY,
                        startsAt: formatLocalDateTime(startsAt),
                        endsAt: formatLocalDateTime(endsAt),
                      });
                    }}
                  />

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
                        className={`flex h-full flex-col rounded-[1.1rem] border px-4 py-3 text-left ${dragPreviewLayout.kind === 'block' ? 'border-dashed' : ''}`}
                        style={{
                          borderColor: dragPreviewLayout.kind === 'event'
                            ? 'var(--calendar-event-border)'
                            : dragPreviewLayout.kind === 'block'
                              ? 'var(--calendar-planned-border)'
                              : 'var(--calendar-tracked-border)',
                          borderStyle: dragPreviewLayout.kind === 'block' ? undefined : 'solid',
                          background: dragPreviewLayout.kind === 'event'
                            ? 'var(--calendar-event-bg)'
                            : dragPreviewLayout.kind === 'block'
                              ? 'var(--calendar-planned-bg)'
                              : 'var(--calendar-tracked-bg)',
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), 0 18px 38px rgba(0,0,0,0.22)',
                        }}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span
                            className="text-[10px] font-black uppercase tracking-[0.12em]"
                            style={{
                              color: dragPreviewLayout.kind === 'event'
                                ? 'var(--calendar-event-label)'
                                : dragPreviewLayout.kind === 'block'
                                  ? 'var(--calendar-planned-label)'
                                  : 'var(--calendar-tracked-label)',
                            }}
                          >
                            {dragPreviewLayout.kind === 'event'
                              ? 'Event'
                              : dragPreviewLayout.kind === 'block'
                                ? 'Planned'
                                : 'Tracked'}
                          </span>
                          <span
                            className="h-2 w-2 shrink-0 rounded-full border border-white/10"
                            style={{
                              background: dragPreviewLayout.kind === 'event'
                                ? 'var(--calendar-event-border)'
                                : dragPreviewLayout.kind === 'block'
                                  ? 'var(--calendar-planned-border)'
                                  : 'var(--calendar-tracked-border)',
                            }}
                          />
                        </div>
                        <div className="line-clamp-3 text-[13px] font-semibold leading-5 text-[var(--text-primary)]">
                          {dragPreviewLayout.title}
                        </div>
                        <div
                          className="mt-auto pt-3 text-[10px] font-black uppercase tracking-[0.08em]"
                          style={{
                            color: dragPreviewLayout.kind === 'event'
                              ? 'var(--calendar-event-label)'
                              : dragPreviewLayout.kind === 'block'
                                ? 'var(--calendar-planned-label)'
                                : 'var(--calendar-tracked-label)',
                          }}
                        >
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
                          className="group relative h-full overflow-hidden rounded-[1.1rem] border"
                          style={{
                            borderColor: layout.kind === 'event'
                              ? 'var(--calendar-event-border)'
                              : layout.kind === 'block'
                                ? 'var(--calendar-planned-border)'
                                : 'var(--calendar-tracked-border)',
                            borderStyle: layout.kind === 'block' ? 'dashed' : 'solid',
                            borderWidth: layout.kind === 'block' ? '1.5px' : '1px',
                            background: 'linear-gradient(180deg, var(--surface-1), var(--surface-2))',
                            opacity: 1,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), 0 14px 28px rgba(0,0,0,0.18)',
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
      {quickCreateMenu && quickCreateMenuViewportPosition && typeof document !== 'undefined'
        ? createPortal(
          <div
            ref={quickCreateMenuRef}
            className="fixed z-[1300] overflow-hidden rounded-[1.1rem] border p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.22)]"
            style={{
              top: quickCreateMenuViewportPosition.top,
              left: quickCreateMenuViewportPosition.left,
              width: quickCreateMenuWidth,
              borderColor: 'var(--surface-border)',
              background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 84%, var(--text-primary) 16%)',
            }}
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
          >
            {[
              { id: 'event', label: 'New event' },
              { id: 'block', label: 'Plan task' },
              { id: 'time_entry', label: 'Log time' },
            ].map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  onOpenCreateEditor(
                    action.id as 'event' | 'block' | 'time_entry',
                    quickCreateMenu.startsAt,
                    quickCreateMenu.endsAt,
                    false,
                  );
                  setQuickCreateMenu(null);
                }}
                className="flex w-full items-center rounded-[1rem] text-left font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-2)]"
                style={{
                  padding: `${10 * quickCreateMenuScale}px ${12 * quickCreateMenuScale}px`,
                  fontSize: `${14 * quickCreateMenuScale}px`,
                }}
              >
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )
        : null}
    </>
  );
};
