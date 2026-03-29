import React, { useEffect, useMemo, useState } from 'react';
import type { CalendarRangeSnapshot, CalendarView, EventEntity, TaskScheduleBlockEntity, TaskTimeEntryEntity } from '../../types/temporal';
import type { CalendarWidgetConfig, TaskEntity } from '../../types/widget';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import {
  CALENDAR_VIEW_PRESETS,
  countVisibleItems,
  createCalendarDays,
  getCalendarTitle,
  getCalendarRange,
  getDefaultCreateRange,
  snapshotHasLayer,
  shiftFocusDate,
} from './calendarUtils';

interface CalendarWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: CalendarWidgetConfig) => void;
}

type EditorState =
  | null
  | {
    mode: 'create';
    itemType: 'event' | 'block';
    startsAt: string;
    endsAt: string;
    allDay: boolean;
    taskId: string;
    title: string;
  }
  | {
    mode: 'edit';
    itemType: 'event' | 'block' | 'time_entry';
    event?: EventEntity;
    block?: TaskScheduleBlockEntity;
    entry?: TaskTimeEntryEntity;
  };

type DragInteractionState =
  | null
  | {
    pointerId: number;
    itemType: 'event' | 'block';
    itemId: string;
    mode: 'move' | 'resize';
    originalStartsAt: string;
    originalEndsAt: string;
    dayKey: string;
    startClientY: number;
  };

const EMPTY_TASKS: TaskEntity[] = [];

const normalizeCalendarConfig = (config?: unknown): CalendarWidgetConfig => {
  const value = (config ?? {}) as Partial<CalendarWidgetConfig>;
  return {
    version: 1,
    view: value.view ?? 'week',
    focusDate: value.focusDate ?? null,
    visibleLayers: value.visibleLayers ?? ['events', 'deadlines', 'planned', 'tracked'],
    filters: {
      workflowIds: value.filters?.workflowIds ?? [],
      taskTypeIds: value.filters?.taskTypeIds ?? [],
      includeCompletedTasks: value.filters?.includeCompletedTasks ?? false,
    },
    showWeekends: value.showWeekends ?? true,
  };
};

const toDateInput = (value: string | null): string => (value ? value.slice(0, 10) : '');
const toDateTimeLocal = (value: string): string => {
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
};
const fromDateTimeLocal = (value: string): string => new Date(value).toISOString();

const getItemDayKey = (value: string): string => new Date(value).toISOString().slice(0, 10);

const filterTasksForCalendar = (tasks: TaskEntity[], config: CalendarWidgetConfig): TaskEntity[] =>
  tasks.filter((task) => {
    if (!config.filters.includeCompletedTasks && task.completed) {
      return false;
    }
    if (config.filters.workflowIds.length > 0 && !config.filters.workflowIds.includes(task.workflow_id)) {
      return false;
    }
    if (config.filters.taskTypeIds.length > 0 && !config.filters.taskTypeIds.includes(task.task_type_id ?? '')) {
      return false;
    }
    return true;
  });

const hours = Array.from({ length: 24 }, (_, index) => index);
const HOUR_HEIGHT = 42;
const MINUTES_STEP = 15;

export const CalendarWidget: React.FC<CalendarWidgetProps> = ({ widgetId, config, onConfigChange }) => {
  const calendarConfig = useMemo(() => normalizeCalendarConfig(config), [config]);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const loadCalendarRange = useCalendarStore((state) => state.loadCalendarRange);
  const createEvent = useCalendarStore((state) => state.createEvent);
  const updateEvent = useCalendarStore((state) => state.updateEvent);
  const deleteEvent = useCalendarStore((state) => state.deleteEvent);
  const createScheduleBlock = useCalendarStore((state) => state.createScheduleBlock);
  const updateScheduleBlock = useCalendarStore((state) => state.updateScheduleBlock);
  const deleteScheduleBlock = useCalendarStore((state) => state.deleteScheduleBlock);
  const updateTimeEntry = useCalendarStore((state) => state.updateTimeEntry);
  const deleteTimeEntry = useCalendarStore((state) => state.deleteTimeEntry);
  const moveWidget = useWidgetStore((state) => state.moveWidget);
  const [snapshot, setSnapshot] = useState<CalendarRangeSnapshot>({
    events: [],
    deadlines: [],
    schedule_blocks: [],
    time_entries: [],
    active_time_entry: null,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [editorState, setEditorState] = useState<EditorState>(null);
  const [dragInteraction, setDragInteraction] = useState<DragInteractionState>(null);

  const visibleTasks = useMemo(
    () => filterTasksForCalendar(workspaceTasks, calendarConfig),
    [calendarConfig, workspaceTasks],
  );
  const visibleTaskIds = useMemo(() => new Set(visibleTasks.map((task) => task.id)), [visibleTasks]);
  const calendarTitle = useMemo(
    () => getCalendarTitle(calendarConfig.view, calendarConfig.focusDate),
    [calendarConfig.focusDate, calendarConfig.view],
  );
  const days = useMemo(
    () => createCalendarDays(calendarConfig.view, calendarConfig.focusDate, calendarConfig.showWeekends),
    [calendarConfig.focusDate, calendarConfig.showWeekends, calendarConfig.view],
  );

  const refreshVisibleRange = async () => {
    if (!activeWorkspaceId) {
      return;
    }
    const { from, to } = getCalendarRange(calendarConfig.view, calendarConfig.focusDate);
    setIsLoading(true);
    await loadCalendarRange(activeWorkspaceId, from, to, true)
      .then((nextSnapshot) => setSnapshot(nextSnapshot))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void refreshVisibleRange();
  }, [activeWorkspaceId, calendarConfig.focusDate, calendarConfig.view, loadCalendarRange]);

  useEffect(() => {
    if (!dragInteraction || !activeWorkspaceId) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== dragInteraction.pointerId) {
        return;
      }
      event.preventDefault();
    };

    const handlePointerUp = async (event: PointerEvent) => {
      if (event.pointerId !== dragInteraction.pointerId) {
        return;
      }

      const deltaY = event.clientY - dragInteraction.startClientY;
      const deltaMinutes = Math.round((deltaY / HOUR_HEIGHT) * 60 / MINUTES_STEP) * MINUTES_STEP;
      const originalStartsAt = new Date(dragInteraction.originalStartsAt);
      const originalEndsAt = new Date(dragInteraction.originalEndsAt);
      const nextStartsAt = new Date(originalStartsAt);
      const nextEndsAt = new Date(originalEndsAt);

      if (dragInteraction.mode === 'move') {
        nextStartsAt.setMinutes(nextStartsAt.getMinutes() + deltaMinutes);
        nextEndsAt.setMinutes(nextEndsAt.getMinutes() + deltaMinutes);
      } else {
        nextEndsAt.setMinutes(nextEndsAt.getMinutes() + deltaMinutes);
        if (nextEndsAt.getTime() <= nextStartsAt.getTime() + MINUTES_STEP * 60_000) {
          nextEndsAt.setTime(nextStartsAt.getTime() + MINUTES_STEP * 60_000);
        }
      }

      try {
        if (dragInteraction.itemType === 'event') {
          await updateEvent(activeWorkspaceId, dragInteraction.itemId, {
            starts_at: nextStartsAt.toISOString(),
            ends_at: nextEndsAt.toISOString(),
          });
        } else {
          await updateScheduleBlock(activeWorkspaceId, dragInteraction.itemId, {
            starts_at: nextStartsAt.toISOString(),
            ends_at: nextEndsAt.toISOString(),
          });
        }
        await refreshVisibleRange();
      } finally {
        setDragInteraction(null);
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (event.pointerId === dragInteraction.pointerId) {
        setDragInteraction(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [activeWorkspaceId, dragInteraction, updateEvent, updateScheduleBlock]);

  const applyView = async (view: CalendarView) => {
    const nextConfig: CalendarWidgetConfig = { ...calendarConfig, view };
    onConfigChange(nextConfig);

    const widget = workspaces.flatMap((workspace) => workspace.widgets).find((item) => item.id === widgetId);
    if (!widget?.layout) {
      return;
    }

    const preset = CALENDAR_VIEW_PRESETS[view];
    await moveWidget(widgetId, {
      ...widget.layout,
      w: preset.w,
      h: preset.h,
    });
  };

  const toggleLayer = (layer: CalendarWidgetConfig['visibleLayers'][number]) => {
    const nextVisibleLayers = calendarConfig.visibleLayers.includes(layer)
      ? calendarConfig.visibleLayers.filter((item) => item !== layer)
      : [...calendarConfig.visibleLayers, layer];
    onConfigChange({
      ...calendarConfig,
      visibleLayers: nextVisibleLayers,
    });
  };

  const setFocusDate = (nextFocusDate: string | null) => {
    onConfigChange({
      ...calendarConfig,
      focusDate: nextFocusDate,
    });
  };

  const openCreateEditor = (itemType: 'event' | 'block', startsAt?: string, endsAt?: string, allDay = false) => {
    const fallbackRange = getDefaultCreateRange();
    setEditorState({
      mode: 'create',
      itemType,
      startsAt: startsAt ?? fallbackRange.startsAt,
      endsAt: endsAt ?? fallbackRange.endsAt,
      allDay,
      taskId: visibleTasks[0]?.id ?? '',
      title: '',
    });
  };

  const visibleEvents = snapshotHasLayer(calendarConfig, 'events') ? snapshot.events : [];
  const visibleDeadlines = snapshotHasLayer(calendarConfig, 'deadlines')
    ? snapshot.deadlines.filter((deadline) => visibleTaskIds.has(deadline.task_id))
    : [];
  const visibleScheduleBlocks = snapshotHasLayer(calendarConfig, 'planned')
    ? snapshot.schedule_blocks.filter((block) => visibleTaskIds.has(block.task_id))
    : [];
  const visibleTimeEntries = snapshotHasLayer(calendarConfig, 'tracked')
    ? snapshot.time_entries.filter((entry) => visibleTaskIds.has(entry.task_id))
    : [];

  const renderDayHeader = (day: Date) => {
    const dayKey = day.toISOString().slice(0, 10);
    const dayDeadlines = visibleDeadlines.filter((deadline) => deadline.due_date === dayKey);
    return (
      <div className="border-b border-[var(--surface-border)] px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              {day.toLocaleDateString(undefined, { weekday: 'short' })}
            </p>
            <p className="text-sm font-bold text-[var(--text-primary)]">
              {day.toLocaleDateString()}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const startsAt = new Date(day);
              startsAt.setHours(9, 0, 0, 0);
              const endsAt = new Date(day);
              endsAt.setHours(10, 0, 0, 0);
              openCreateEditor('event', startsAt.toISOString(), endsAt.toISOString(), false);
            }}
            className="rounded-xl border border-[rgba(255,255,255,0.1)] px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
          >
            Add
          </button>
        </div>
        {dayDeadlines.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {dayDeadlines.map((deadline) => (
              <span
                key={deadline.id}
                className="rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em]"
                style={{
                  borderColor: deadline.completed ? 'rgba(16,185,129,0.32)' : 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)',
                  background: deadline.completed ? 'rgba(16,185,129,0.1)' : 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)',
                  color: 'var(--text-primary)',
                }}
              >
                Deadline · {deadline.task_title}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  const renderTimedItem = (
    item: EventEntity | TaskScheduleBlockEntity | TaskTimeEntryEntity,
    itemType: 'event' | 'block' | 'time_entry',
    dayKey: string,
  ) => {
    const startsAt = new Date(
      itemType === 'event'
        ? (item as EventEntity).starts_at
        : itemType === 'block'
          ? (item as TaskScheduleBlockEntity).starts_at
          : (item as TaskTimeEntryEntity).started_at,
    );
    const endsAt = new Date(
      itemType === 'time_entry'
        ? ((item as TaskTimeEntryEntity).ended_at ?? new Date().toISOString())
        : itemType === 'block'
          ? (item as TaskScheduleBlockEntity).ends_at
          : (item as EventEntity).ends_at,
    );
    const minutesFromMidnight = startsAt.getHours() * 60 + startsAt.getMinutes();
    const top = (minutesFromMidnight / 60) * HOUR_HEIGHT;
    const height = Math.max(28, ((endsAt.getTime() - startsAt.getTime()) / 3_600_000) * HOUR_HEIGHT);
    const title = itemType === 'event' ? item.title : item.task_title;
    const borderColor = itemType === 'time_entry'
      ? 'rgba(16,185,129,0.55)'
      : itemType === 'block'
        ? 'rgba(245,158,11,0.55)'
        : 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)';

    return (
      <div
        key={`${itemType}-${item.id}`}
        className="absolute left-2 right-2"
        style={{
          top,
          height,
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (itemType === 'event') {
              setEditorState({ mode: 'edit', itemType: 'event', event: item as EventEntity });
            } else if (itemType === 'block') {
              setEditorState({ mode: 'edit', itemType: 'block', block: item as TaskScheduleBlockEntity });
            } else {
              setEditorState({ mode: 'edit', itemType: 'time_entry', entry: item as TaskTimeEntryEntity });
            }
          }}
          onPointerDown={(event) => {
            if (itemType === 'time_entry') {
              return;
            }
            event.stopPropagation();
            setDragInteraction({
              pointerId: event.pointerId,
              itemType,
              itemId: item.id,
              mode: 'move',
              originalStartsAt: startsAt.toISOString(),
              originalEndsAt: endsAt.toISOString(),
              dayKey,
              startClientY: event.clientY,
            });
          }}
          className="absolute inset-0 rounded-xl border px-2 py-1 text-left text-[11px] font-semibold text-[var(--text-primary)]"
          style={{
            borderColor,
            background: 'rgba(15,23,42,0.78)',
            cursor: itemType === 'time_entry' ? 'pointer' : 'grab',
          }}
        >
          <div>{title}</div>
          <div className="mt-1 text-[10px] text-[var(--text-secondary)]">
            {startsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' - '}
            {endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        </button>
        {itemType !== 'time_entry' ? (
          <button
            type="button"
            aria-label="Resize item"
            onPointerDown={(event) => {
              event.stopPropagation();
              setDragInteraction({
                pointerId: event.pointerId,
                itemType,
                itemId: item.id,
                mode: 'resize',
                originalStartsAt: startsAt.toISOString(),
                originalEndsAt: endsAt.toISOString(),
                dayKey,
                startClientY: event.clientY,
              });
            }}
            className="absolute bottom-0 left-1/2 h-2 w-10 -translate-x-1/2 rounded-full border border-[rgba(255,255,255,0.14)] bg-[rgba(255,255,255,0.18)]"
            style={{ cursor: 'ns-resize' }}
          />
        ) : null}
      </div>
    );
  };

  const renderEditor = () => {
    if (!editorState || !activeWorkspaceId) {
      return null;
    }

    const isCreate = editorState.mode === 'create';
    const itemType = editorState.itemType;
    const startsAt = isCreate
      ? editorState.startsAt
      : editorState.itemType === 'event'
        ? editorState.event?.starts_at ?? new Date().toISOString()
        : editorState.itemType === 'block'
          ? editorState.block?.starts_at ?? new Date().toISOString()
          : editorState.entry?.started_at ?? new Date().toISOString();
    const endsAt = isCreate
      ? editorState.endsAt
      : editorState.itemType === 'event'
        ? editorState.event?.ends_at ?? new Date().toISOString()
        : editorState.itemType === 'block'
          ? editorState.block?.ends_at ?? new Date().toISOString()
          : editorState.entry?.ended_at ?? new Date().toISOString();
    const allDay = isCreate
      ? editorState.allDay
      : editorState.itemType === 'event'
        ? editorState.event?.all_day ?? false
        : editorState.itemType === 'block'
          ? editorState.block?.all_day ?? false
          : false;

    return (
      <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm">
        <div
          className="w-full max-w-xl rounded-[1.6rem] border p-5"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-[var(--text-primary)]">
                {isCreate ? 'Create item' : 'Edit item'}
              </h3>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {itemType === 'event' ? 'Calendar event' : itemType === 'block' ? 'Planned task block' : 'Tracked work entry'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditorState(null)}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-sm text-[var(--text-secondary)]"
            >
              Close
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {itemType === 'event' ? (
              <label className="space-y-2 sm:col-span-2">
                <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Title</span>
                <input
                  defaultValue={isCreate ? editorState.title : editorState.event?.title ?? ''}
                  onChange={(event) => {
                    if (isCreate) {
                      setEditorState({ ...editorState, title: event.target.value });
                    }
                  }}
                  className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </label>
            ) : null}

            {itemType !== 'event' ? (
              <label className="space-y-2 sm:col-span-2">
                <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Task</span>
                <select
                  defaultValue={isCreate ? editorState.taskId : itemType === 'block' ? editorState.block?.task_id : editorState.entry?.task_id}
                  onChange={(event) => {
                    if (isCreate && editorState.itemType === 'block') {
                      setEditorState({ ...editorState, taskId: event.target.value });
                    }
                  }}
                  disabled={!isCreate}
                  className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  {visibleTasks.map((task) => (
                    <option key={task.id} value={task.id}>{task.title}</option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="space-y-2">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Starts</span>
              <input
                type="datetime-local"
                id="calendar-editor-start"
                defaultValue={toDateTimeLocal(startsAt)}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>

            {itemType !== 'time_entry' || isCreate || editorState.entry?.ended_at ? (
              <label className="space-y-2">
                <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Ends</span>
                <input
                  type="datetime-local"
                  id="calendar-editor-end"
                  defaultValue={toDateTimeLocal(endsAt)}
                  className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </label>
            ) : null}

            {itemType !== 'time_entry' ? (
              <label className="flex items-center gap-3 sm:col-span-2">
                <input
                  type="checkbox"
                  defaultChecked={allDay}
                  id="calendar-editor-all-day"
                />
                <span className="text-sm text-[var(--text-primary)]">All day</span>
              </label>
            ) : null}
          </div>

          <div className="mt-5 flex items-center justify-between gap-3">
            {!isCreate ? (
              <button
                type="button"
                onClick={async () => {
                  if (itemType === 'event' && editorState.event) {
                    await deleteEvent(activeWorkspaceId, editorState.event.id);
                  } else if (itemType === 'block' && editorState.block) {
                    await deleteScheduleBlock(activeWorkspaceId, editorState.block.id);
                  } else if (itemType === 'time_entry' && editorState.entry) {
                    await deleteTimeEntry(activeWorkspaceId, editorState.entry.id);
                  }
                  setEditorState(null);
                  const { from, to } = getCalendarRange(calendarConfig.view, calendarConfig.focusDate);
                  setSnapshot(await loadCalendarRange(activeWorkspaceId, from, to, true));
                }}
                className="rounded-xl border border-red-500/30 px-4 py-2 text-sm font-bold text-red-300"
              >
                Delete
              </button>
            ) : <span />}

            <button
              type="button"
              onClick={async () => {
                const startInput = document.getElementById('calendar-editor-start') as HTMLInputElement | null;
                const endInput = document.getElementById('calendar-editor-end') as HTMLInputElement | null;
                const allDayInput = document.getElementById('calendar-editor-all-day') as HTMLInputElement | null;
                const startsAtValue = startInput?.value ? fromDateTimeLocal(startInput.value) : startsAt;
                const endsAtValue = endInput?.value ? fromDateTimeLocal(endInput.value) : endsAt;

                if (isCreate) {
                  if (itemType === 'event') {
                    await createEvent(activeWorkspaceId, {
                      title: editorState.title.trim() || 'New event',
                      description: '',
                      starts_at: startsAtValue,
                      ends_at: endsAtValue,
                      all_day: allDayInput?.checked ?? false,
                      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                      color: null,
                      location: null,
                      status: 'confirmed',
                    });
                  } else {
                    await createScheduleBlock(activeWorkspaceId, {
                      taskId: editorState.taskId,
                      starts_at: startsAtValue,
                      ends_at: endsAtValue,
                      all_day: allDayInput?.checked ?? false,
                      status: 'planned',
                      source: 'manual',
                    });
                  }
                } else if (itemType === 'event' && editorState.event) {
                  await updateEvent(activeWorkspaceId, editorState.event.id, {
                    starts_at: startsAtValue,
                    ends_at: endsAtValue,
                    all_day: allDayInput?.checked ?? false,
                  });
                } else if (itemType === 'block' && editorState.block) {
                  await updateScheduleBlock(activeWorkspaceId, editorState.block.id, {
                    starts_at: startsAtValue,
                    ends_at: endsAtValue,
                    all_day: allDayInput?.checked ?? false,
                  });
                } else if (itemType === 'time_entry' && editorState.entry) {
                  await updateTimeEntry(activeWorkspaceId, editorState.entry.id, {
                    started_at: startsAtValue,
                    ended_at: endsAtValue,
                  });
                }

                setEditorState(null);
                const { from, to } = getCalendarRange(calendarConfig.view, calendarConfig.focusDate);
                setSnapshot(await loadCalendarRange(activeWorkspaceId, from, to, true));
              }}
              className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)] px-4 py-2 text-sm font-black text-[var(--text-primary)]"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <section
        className="rounded-[1.4rem] border p-3"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-2">
              <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                Visible Range
              </p>
              <p className="text-sm font-bold text-[var(--text-primary)]">{calendarTitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setFocusDate(shiftFocusDate(calendarConfig.view, calendarConfig.focusDate, -1))}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setFocusDate(null)}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setFocusDate(shiftFocusDate(calendarConfig.view, calendarConfig.focusDate, 1))}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            >
              Next
            </button>
            {(['day', 'three_day', 'week', 'month'] as CalendarView[]).map((view) => (
              <button
                key={view}
                type="button"
                onClick={() => void applyView(view)}
                className="rounded-xl border px-3 py-2 text-xs font-black uppercase tracking-[0.12em]"
                style={{
                  borderColor: calendarConfig.view === view ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)' : 'rgba(255,255,255,0.1)',
                  background: calendarConfig.view === view ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' : 'transparent',
                  color: 'var(--text-primary)',
                }}
              >
                {view.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={toDateInput(calendarConfig.focusDate)}
              onChange={(event) => setFocusDate(event.target.value || null)}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] bg-transparent px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => openCreateEditor('event')}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            >
              New Event
            </button>
            <button
              type="button"
              onClick={() => openCreateEditor('block')}
              className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            >
              Plan Task
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {(['events', 'deadlines', 'planned', 'tracked'] as CalendarWidgetConfig['visibleLayers']).map((layer) => (
            <button
              key={layer}
              type="button"
              onClick={() => toggleLayer(layer)}
              className="rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em]"
              style={{
                borderColor: calendarConfig.visibleLayers.includes(layer) ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.34)' : 'rgba(255,255,255,0.12)',
                background: calendarConfig.visibleLayers.includes(layer) ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)' : 'transparent',
                color: 'var(--text-primary)',
              }}
            >
              {layer}
            </button>
          ))}

          <button
            type="button"
            onClick={() => onConfigChange({ ...calendarConfig, visibleLayers: ['planned', 'deadlines'] })}
            className="rounded-full border border-[rgba(255,255,255,0.12)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
          >
            Plan
          </button>
          <button
            type="button"
            onClick={() => onConfigChange({ ...calendarConfig, visibleLayers: ['tracked', 'events', 'deadlines'] })}
            className="rounded-full border border-[rgba(255,255,255,0.12)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
          >
            Reality
          </button>
          <button
            type="button"
            onClick={() => onConfigChange({ ...calendarConfig, visibleLayers: ['events', 'deadlines', 'planned', 'tracked'] })}
            className="rounded-full border border-[rgba(255,255,255,0.12)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
          >
            Both
          </button>
          <button
            type="button"
            onClick={() => onConfigChange({ ...calendarConfig, showWeekends: !calendarConfig.showWeekends })}
            className="rounded-full border border-[rgba(255,255,255,0.12)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
          >
            {calendarConfig.showWeekends ? 'Hide weekends' : 'Show weekends'}
          </button>
          <span className="ml-auto text-xs text-[var(--text-secondary)]">
            {isLoading ? 'Loading…' : `${countVisibleItems(snapshot, calendarConfig)} visible items`}
          </span>
        </div>
      </section>

      {calendarConfig.view === 'month' ? (
        <div className="grid min-h-0 flex-1 grid-cols-7 gap-2 overflow-auto">
          {days.map((day) => {
            const dayKey = day.toISOString().slice(0, 10);
            const dayItems = [
              ...visibleEvents.filter((item) => getItemDayKey(item.starts_at) === dayKey).map((item) => ({ key: `event-${item.id}`, label: item.title, type: 'event' as const, item })),
              ...visibleScheduleBlocks.filter((item) => getItemDayKey(item.starts_at) === dayKey).map((item) => ({ key: `block-${item.id}`, label: item.task_title, type: 'block' as const, item })),
              ...visibleTimeEntries.filter((item) => getItemDayKey(item.started_at) === dayKey).map((item) => ({ key: `time-${item.id}`, label: item.task_title, type: 'time' as const, item })),
              ...visibleDeadlines.filter((item) => item.due_date === dayKey).map((item) => ({ key: item.id, label: `Deadline · ${item.task_title}`, type: 'deadline' as const, item })),
            ];

            return (
              <button
                key={dayKey}
                type="button"
                onClick={() => onConfigChange({ ...calendarConfig, view: 'day', focusDate: dayKey })}
                className="min-h-[8.5rem] rounded-[1.25rem] border p-3 text-left"
                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-[var(--text-primary)]">{day.getDate()}</span>
                  <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                    {day.toLocaleDateString(undefined, { weekday: 'short' })}
                  </span>
                </div>
                <div className="mt-3 space-y-1">
                  {dayItems.slice(0, 4).map((item) => (
                    <div
                      key={item.key}
                      className="truncate rounded-lg border px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                      style={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)' }}
                    >
                      {item.label}
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-[1.35rem] border" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <div className="grid" style={{ gridTemplateColumns: `72px repeat(${days.length}, minmax(0, 1fr))` }}>
            <div className="border-r border-[var(--surface-border)] bg-[rgba(255,255,255,0.03)]">
              <div className="h-[77px] border-b border-[var(--surface-border)]" />
              <div className="relative">
                {hours.map((hour) => (
                  <div key={hour} className="h-[42px] border-b border-[rgba(255,255,255,0.04)] px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                    {String(hour).padStart(2, '0')}:00
                  </div>
                ))}
              </div>
            </div>

            {days.map((day) => {
              const dayKey = day.toISOString().slice(0, 10);
              const dayEvents = visibleEvents.filter((event) => getItemDayKey(event.starts_at) === dayKey && !event.all_day);
              const dayBlocks = visibleScheduleBlocks.filter((block) => getItemDayKey(block.starts_at) === dayKey && !block.all_day);
              const dayEntries = visibleTimeEntries.filter((entry) => getItemDayKey(entry.started_at) === dayKey);
              const allDayItems = [
                ...visibleEvents.filter((event) => getItemDayKey(event.starts_at) === dayKey && event.all_day).map((event) => ({ key: `event-${event.id}`, label: event.title, onClick: () => setEditorState({ mode: 'edit', itemType: 'event', event }) })),
                ...visibleScheduleBlocks.filter((block) => getItemDayKey(block.starts_at) === dayKey && block.all_day).map((block) => ({ key: `block-${block.id}`, label: block.task_title, onClick: () => setEditorState({ mode: 'edit', itemType: 'block', block }) })),
              ];

              return (
                <div key={dayKey} className="border-r border-[var(--surface-border)]">
                  {renderDayHeader(new Date(day))}
                  <div className="border-b border-[var(--surface-border)] px-2 py-2">
                    <div className="flex min-h-[2rem] flex-wrap gap-2">
                      {allDayItems.length > 0 ? allDayItems.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={item.onClick}
                          className="rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-[var(--text-primary)]"
                          style={{ borderColor: 'rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)' }}
                        >
                          {item.label}
                        </button>
                      )) : (
                        <button
                          type="button"
                          onClick={() => openCreateEditor('block', `${dayKey}T00:00:00.000Z`, `${dayKey}T23:59:00.000Z`, true)}
                          className="rounded-full border border-dashed border-[rgba(255,255,255,0.12)] px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                        >
                          Add all-day
                        </button>
                      )}
                    </div>
                  </div>
                  <div
                    className="relative"
                    style={{ height: hours.length * HOUR_HEIGHT }}
                    onDoubleClick={(event) => {
                      const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
                      const offsetY = event.clientY - rect.top;
                      const hour = Math.floor(offsetY / HOUR_HEIGHT);
                      const minute = Math.floor(((offsetY % HOUR_HEIGHT) / HOUR_HEIGHT) * 60 / 15) * 15;
                      const startsAt = new Date(day);
                      startsAt.setHours(hour, minute, 0, 0);
                      const endsAt = new Date(startsAt);
                      endsAt.setHours(endsAt.getHours() + 1);
                      openCreateEditor('event', startsAt.toISOString(), endsAt.toISOString(), false);
                    }}
                  >
                    {hours.map((hour) => (
                      <div key={hour} className="h-[42px] border-b border-[rgba(255,255,255,0.04)]" />
                    ))}
                    {dayEvents.map((event) => renderTimedItem(event, 'event', dayKey))}
                    {dayBlocks.map((block) => renderTimedItem(block, 'block', dayKey))}
                    {dayEntries.map((entry) => renderTimedItem(entry, 'time_entry', dayKey))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {renderEditor()}
    </div>
  );
};
