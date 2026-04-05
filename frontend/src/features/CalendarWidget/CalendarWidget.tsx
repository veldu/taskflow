import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import type { CalendarRangeSnapshot, CalendarView } from '../../types/temporal';
import type { CalendarWidgetConfig, TaskEntity } from '../../types/widget';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { deriveInitiativePresentations } from '../epics/initiativePresentation';
import {
  CALENDAR_VIEW_PRESETS,
  createCalendarDays,
  formatLocalDateKey,
  formatLocalDateTime,
  getCalendarTitle,
  getCalendarRange,
  getDefaultCreateRange,
  parseLocalDateKey,
  snapshotHasLayer,
  shiftFocusDate,
} from './calendarUtils';
import { LAYER_LABELS, VIEW_OPTIONS, TIMELINE_GUTTER_WIDTH, HOUR_HEIGHT } from './calendarConstants';
import { CalendarEditorModal } from './CalendarEditorModal';
import { CalendarMonthView } from './CalendarMonthView';
import { CalendarTimedView } from './CalendarTimedView';
import {
  buildEpicMilestones,
  buildCalendarDeadlinesFromTasks,
  clamp,
  filterTasksForCalendar,
  floorMinutesToStep,
  getDateMinutes,
  normalizeCalendarConfig,
  roundMinutesToStep,
  setDateMinutes,
  syncScheduleBlocksWithTasks,
  syncTimeEntriesWithTasks,
  toDateInput,
} from './calendarHelpers';
import type {
  CalendarDragInteractionState,
  CalendarEditorState,
  CalendarMovePointerDownPayload,
} from './calendarTypes';
import { TaskListFilterDropdown } from '../TaskListWidget/TaskListFilterDropdown';

interface CalendarWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: CalendarWidgetConfig) => void;
}

const EMPTY_TASKS: TaskEntity[] = [];
const EMPTY_INITIATIVES: ReturnType<typeof useInitiativeStore.getState>['initiativesByWorkspace'][string] = [];
const CALENDAR_LAYERS = ['events', 'deadlines', 'planned', 'tracked', 'epics'] as const;

export const CalendarWidget: React.FC<CalendarWidgetProps> = ({ widgetId, config, onConfigChange }) => {
  const calendarConfig = useMemo(() => normalizeCalendarConfig(config), [config]);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const workspaceInitiatives = useInitiativeStore((state) => activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES);
  const openEpicEditModal = useWorkspaceUIStore((state) => state.openEpicEditModal);

  const loadCalendarRange = useCalendarStore((state) => state.loadCalendarRange);
  const createEvent = useCalendarStore((state) => state.createEvent);
  const updateEvent = useCalendarStore((state) => state.updateEvent);
  const deleteEvent = useCalendarStore((state) => state.deleteEvent);
  const createScheduleBlock = useCalendarStore((state) => state.createScheduleBlock);
  const updateScheduleBlock = useCalendarStore((state) => state.updateScheduleBlock);
  const deleteScheduleBlock = useCalendarStore((state) => state.deleteScheduleBlock);
  const createTimeEntry = useCalendarStore((state) => state.createTimeEntry);
  const updateTimeEntry = useCalendarStore((state) => state.updateTimeEntry);
  const deleteTimeEntry = useCalendarStore((state) => state.deleteTimeEntry);
  const moveWidget = useWidgetStore((state) => state.moveWidget);

  const timedGridRef = useRef<HTMLDivElement | null>(null);
  const timedScrollViewportRef = useRef<HTMLDivElement | null>(null);
  const lastAutoScrollKeyRef = useRef<string | null>(null);
  const scrollHideTimerRef = useRef<number | null>(null);
  const movePointerDownRef = useRef<CalendarMovePointerDownPayload | null>(null);
  const viewMenuRef = useRef<HTMLDivElement | null>(null);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const [snapshot, setSnapshot] = useState<CalendarRangeSnapshot>({
    events: [],
    deadlines: [],
    schedule_blocks: [],
    time_entries: [],
    active_time_entry: null,
  });
  const [editorState, setEditorState] = useState<CalendarEditorState>(null);
  const [dragInteraction, setDragInteraction] = useState<CalendarDragInteractionState>(null);
  const [isScrolling, setIsScrolling] = useState(false);
  const [scrollbarCompensation, setScrollbarCompensation] = useState(0);
  const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [, setNowMarkerTick] = useState(() => Date.now());
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
  );

  const visibleTasks = useMemo(
    () => filterTasksForCalendar(workspaceTasks, calendarConfig),
    [calendarConfig, workspaceTasks],
  );
  const trackedVisibleTasks = useMemo(
    () => filterTasksForCalendar(workspaceTasks, calendarConfig, { includeCompletedTasks: true }),
    [calendarConfig, workspaceTasks],
  );
  const visibleTaskIds = useMemo(() => new Set(visibleTasks.map((task) => task.id)), [visibleTasks]);
  const trackedVisibleTaskIds = useMemo(() => new Set(trackedVisibleTasks.map((task) => task.id)), [trackedVisibleTasks]);
  const visibleTaskById = useMemo(
    () => new Map(visibleTasks.map((task) => [task.id, task])),
    [visibleTasks],
  );
  const trackedVisibleTaskById = useMemo(
    () => new Map(trackedVisibleTasks.map((task) => [task.id, task])),
    [trackedVisibleTasks],
  );
  const calendarTitle = useMemo(
    () => getCalendarTitle(calendarConfig.view, calendarConfig.focusDate),
    [calendarConfig.focusDate, calendarConfig.view],
  );
  const presentedInitiatives = useMemo(
    () => deriveInitiativePresentations(workspaceInitiatives, workspaceTasks),
    [workspaceInitiatives, workspaceTasks],
  );
  const epicFilterOptions = useMemo(
    () => presentedInitiatives.map((initiative) => ({
      id: initiative.id,
      label: initiative.title,
      color: initiative.color ?? '#38bdf8',
      description: `${initiative.completed_task_count}/${initiative.total_task_count} tasks complete`,
    })),
    [presentedInitiatives],
  );
  const days = useMemo(
    () => createCalendarDays(calendarConfig.view, calendarConfig.focusDate, calendarConfig.showWeekends),
    [calendarConfig.focusDate, calendarConfig.showWeekends, calendarConfig.view],
  );

  const monthFocusDate = calendarConfig.focusDate ? parseLocalDateKey(calendarConfig.focusDate) : new Date();
  const monthColumnCount = calendarConfig.view === 'month' ? (calendarConfig.showWeekends ? 7 : 5) : days.length;
  const visibleRange = useMemo(
    () => getCalendarRange(calendarConfig.view, calendarConfig.focusDate),
    [calendarConfig.focusDate, calendarConfig.view],
  );
  const hourHeight = useMemo(() => HOUR_HEIGHT * calendarConfig.timelineZoom, [calendarConfig.timelineZoom]);

  const refreshVisibleRange = useCallback(async (range = visibleRange) => {
    if (!activeWorkspaceId) {
      return;
    }

    await loadCalendarRange(activeWorkspaceId, range.from, range.to, true)
      .then((nextSnapshot) => setSnapshot(nextSnapshot))
      .finally(() => undefined);
  }, [activeWorkspaceId, loadCalendarRange, visibleRange]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void refreshVisibleRange();
  }, [activeWorkspaceId, refreshVisibleRange]);

  useEffect(() => {
    let intervalId: number | null = null;
    const syncNowMarker = () => {
      setNowMarkerTick(Date.now());
    };

    const now = new Date();
    const msUntilNextMinute = ((60 - now.getSeconds()) * 1000) - now.getMilliseconds();
    const timeoutId = window.setTimeout(() => {
      syncNowMarker();
      intervalId = window.setInterval(syncNowMarker, 60_000);
    }, Math.max(0, msUntilNextMinute));

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  useEffect(() => () => {
    if (scrollHideTimerRef.current) {
      window.clearTimeout(scrollHideTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!isViewMenuOpen && !isFilterMenuOpen && !isCreateMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        viewMenuRef.current?.contains(target)
        || filterMenuRef.current?.contains(target)
        || createMenuRef.current?.contains(target)
      ) {
        return;
      }
      setIsViewMenuOpen(false);
      setIsFilterMenuOpen(false);
      setIsCreateMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsViewMenuOpen(false);
        setIsFilterMenuOpen(false);
        setIsCreateMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCreateMenuOpen, isFilterMenuOpen, isViewMenuOpen]);

  useLayoutEffect(() => {
    if (calendarConfig.view === 'month') {
      return;
    }

    const scrollKey = `${calendarConfig.view}:${calendarConfig.focusDate ?? 'today'}:${days.map((day) => formatLocalDateKey(day)).join('|')}`;
    if (lastAutoScrollKeyRef.current === scrollKey) {
      return;
    }

    let attempts = 0;
    let frame = 0;

    const applyInitialScroll = () => {
      const viewport = timedScrollViewportRef.current;
      if (!viewport) {
        return;
      }

      const hasScrollableContent = viewport.scrollHeight > viewport.clientHeight;
      if (!hasScrollableContent && attempts < 8) {
        attempts += 1;
        frame = window.requestAnimationFrame(applyInitialScroll);
        return;
      }

      viewport.scrollTop = 8 * hourHeight;
      lastAutoScrollKeyRef.current = scrollKey;
    };

    frame = window.requestAnimationFrame(applyInitialScroll);
    return () => window.cancelAnimationFrame(frame);
  }, [calendarConfig.focusDate, calendarConfig.view, days, hourHeight]);

  useEffect(() => {
    if (calendarConfig.view === 'month') {
      setScrollbarCompensation(0);
      return;
    }

    const updateScrollbarCompensation = () => {
      const viewport = timedScrollViewportRef.current;
      if (!viewport) {
        return;
      }
      setScrollbarCompensation(Math.max(0, viewport.offsetWidth - viewport.clientWidth));
    };

    updateScrollbarCompensation();
    window.addEventListener('resize', updateScrollbarCompensation);
    return () => window.removeEventListener('resize', updateScrollbarCompensation);
  }, [calendarConfig.view, days.length, isScrolling]);

  const getDraggedRangeFromCoordinates = useCallback((
    clientX: number,
    clientY: number,
    interaction: NonNullable<CalendarDragInteractionState>,
  ): { startsAt: string; endsAt: string } | null => {
    const gridRect = timedGridRef.current?.getBoundingClientRect();
    if (!gridRect || days.length === 0) {
      return null;
    }

    const gridScale = gridRect.height > 0
      ? gridRect.height / (24 * hourHeight)
      : 1;
    const safeGridScale = gridScale > 0 ? gridScale : 1;
    const scaledTimelineGutterWidth = TIMELINE_GUTTER_WIDTH * safeGridScale;
    const timelineWidth = Math.max(1, gridRect.width - scaledTimelineGutterWidth);
    const dayWidth = timelineWidth / days.length;
    const relativeX = clamp(clientX - gridRect.left - scaledTimelineGutterWidth, 0, timelineWidth - 1);
    const dayIndex = clamp(Math.floor(relativeX / dayWidth), 0, days.length - 1);
    const relativeY = clamp((clientY - gridRect.top) / safeGridScale, 0, 24 * hourHeight - 1);
    const rawPointerMinutes = (relativeY / hourHeight) * 60;
    const pointerMinutes = floorMinutesToStep(rawPointerMinutes);
    const baseDay = days[dayIndex];
    const originalStartsAt = new Date(interaction.originalStartsAt);
    const originalEndsAt = new Date(interaction.originalEndsAt);
    const durationMinutes = Math.max(15, Math.round((originalEndsAt.getTime() - originalStartsAt.getTime()) / 60_000));
    const originalStartMinutes = getDateMinutes(originalStartsAt);

    if (interaction.mode === 'move') {
      const exactStartMinutes = rawPointerMinutes - interaction.pointerOffsetMinutes;
      const nextStartMinutes = clamp(
        roundMinutesToStep(exactStartMinutes),
        0,
        24 * 60 - durationMinutes,
      );
      const nextStart = setDateMinutes(baseDay, nextStartMinutes);
      const nextEnd = new Date(nextStart);
      nextEnd.setMinutes(nextEnd.getMinutes() + durationMinutes);
      return {
        startsAt: formatLocalDateTime(nextStart),
        endsAt: formatLocalDateTime(nextEnd),
      };
    }

    if (interaction.mode === 'resize_start') {
      const nextStartMinutes = clamp(
        roundMinutesToStep(pointerMinutes),
        0,
        getDateMinutes(originalEndsAt) - 15,
      );
      const nextStart = setDateMinutes(baseDay, nextStartMinutes);
      const nextEnd = setDateMinutes(baseDay, getDateMinutes(originalEndsAt));
      return {
        startsAt: formatLocalDateTime(nextStart),
        endsAt: formatLocalDateTime(nextEnd),
      };
    }

    const nextEndMinutes = clamp(
      roundMinutesToStep(pointerMinutes),
      originalStartMinutes + 15,
      24 * 60,
    );
    const nextStart = setDateMinutes(baseDay, originalStartMinutes);
    const safeEndMinutes = nextEndMinutes === 24 * 60 ? 24 * 60 - 15 : nextEndMinutes;
    const nextEnd = setDateMinutes(baseDay, safeEndMinutes);
    return {
      startsAt: formatLocalDateTime(nextStart),
      endsAt: formatLocalDateTime(nextEnd),
    };
  }, [days, hourHeight]);

  const setTimelineZoom = (nextZoom: number) => {
    onConfigChange({
      ...calendarConfig,
      timelineZoom: Math.min(2.5, Math.max(1, Number(nextZoom.toFixed(2)))),
    });
  };

  useEffect(() => {
    if (!dragInteraction || dragInteraction.mode === 'move' || !activeWorkspaceId || !timedGridRef.current) {
      return;
    }

    const getDraggedRange = (event: PointerEvent): { startsAt: string; endsAt: string } | null =>
      getDraggedRangeFromCoordinates(event.clientX, event.clientY, dragInteraction);

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== dragInteraction.pointerId) {
        return;
      }

      event.preventDefault();
      const nextRange = getDraggedRange(event);
      if (!nextRange) {
        return;
      }

      setDragInteraction((current) => {
        if (!current) {
          return current;
        }

        if (
          current.currentStartsAt === nextRange.startsAt &&
          current.currentEndsAt === nextRange.endsAt
        ) {
          return current;
        }

        return {
          ...current,
          currentStartsAt: nextRange.startsAt,
          currentEndsAt: nextRange.endsAt,
        };
      });
    };

    const handlePointerUp = async (event: PointerEvent) => {
      if (event.pointerId !== dragInteraction.pointerId) {
        return;
      }

      const nextRange = getDraggedRange(event);
      if (!nextRange) {
        setDragInteraction(null);
        return;
      }

      const changed = nextRange.startsAt !== dragInteraction.originalStartsAt || nextRange.endsAt !== dragInteraction.originalEndsAt;

      try {
        if (changed) {
          if (dragInteraction.itemType === 'event') {
            await updateEvent(activeWorkspaceId, dragInteraction.itemId, {
              starts_at: nextRange.startsAt,
              ends_at: nextRange.endsAt,
            });
          } else if (dragInteraction.itemType === 'block') {
            await updateScheduleBlock(activeWorkspaceId, dragInteraction.itemId, {
              starts_at: nextRange.startsAt,
              ends_at: nextRange.endsAt,
              source: 'drag_drop',
            });
          } else {
            await updateTimeEntry(activeWorkspaceId, dragInteraction.itemId, {
              started_at: nextRange.startsAt,
              ended_at: nextRange.endsAt,
            });
          }
          await refreshVisibleRange();
        }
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
  }, [activeWorkspaceId, dragInteraction, getDraggedRangeFromCoordinates, refreshVisibleRange, updateEvent, updateScheduleBlock, updateTimeEntry]);

  const handleMovePointerDown = useCallback((payload: CalendarMovePointerDownPayload) => {
    movePointerDownRef.current = payload;
  }, []);

  const handleMoveDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as {
      itemId?: string;
      itemType?: 'event' | 'block' | 'time_entry';
      title?: string;
      startsAt?: string;
      endsAt?: string;
    } | undefined;
    const pointerDown = movePointerDownRef.current;

    if (!data?.itemId || !data.itemType || !data.startsAt || !data.endsAt || !pointerDown) {
      return;
    }

    if (pointerDown.itemId !== data.itemId || pointerDown.itemType !== data.itemType) {
      return;
    }

    setDragInteraction({
      pointerId: 0,
      itemType: data.itemType,
      itemId: data.itemId,
      mode: 'move',
      title: data.title ?? '',
      originalStartsAt: data.startsAt,
      originalEndsAt: data.endsAt,
      currentStartsAt: data.startsAt,
      currentEndsAt: data.endsAt,
      pointerOffsetMinutes: pointerDown.pointerOffsetMinutes,
    });
  }, []);

  const handleMoveDragMove = useCallback((event: DragMoveEvent) => {
    const pointerDown = movePointerDownRef.current;
    if (!pointerDown) {
      return;
    }

    setDragInteraction((current) => {
      if (!current || current.mode !== 'move') {
        return current;
      }

      const nextRange = getDraggedRangeFromCoordinates(
        pointerDown.clientX + event.delta.x,
        pointerDown.clientY + event.delta.y,
        current,
      );

      if (!nextRange) {
        return current;
      }

      if (
        current.currentStartsAt === nextRange.startsAt &&
        current.currentEndsAt === nextRange.endsAt
      ) {
        return current;
      }

      return {
        ...current,
        currentStartsAt: nextRange.startsAt,
        currentEndsAt: nextRange.endsAt,
      };
    });
  }, [getDraggedRangeFromCoordinates]);

  const commitMoveDrag = useCallback(async () => {
    if (!dragInteraction || dragInteraction.mode !== 'move') {
      movePointerDownRef.current = null;
      return;
    }

    const changed = (
      dragInteraction.currentStartsAt !== dragInteraction.originalStartsAt ||
      dragInteraction.currentEndsAt !== dragInteraction.originalEndsAt
    );

    try {
      if (activeWorkspaceId && changed) {
        if (dragInteraction.itemType === 'event') {
          await updateEvent(activeWorkspaceId, dragInteraction.itemId, {
            starts_at: dragInteraction.currentStartsAt,
            ends_at: dragInteraction.currentEndsAt,
          });
        } else if (dragInteraction.itemType === 'block') {
          await updateScheduleBlock(activeWorkspaceId, dragInteraction.itemId, {
            starts_at: dragInteraction.currentStartsAt,
            ends_at: dragInteraction.currentEndsAt,
            source: 'drag_drop',
          });
        } else {
          await updateTimeEntry(activeWorkspaceId, dragInteraction.itemId, {
            started_at: dragInteraction.currentStartsAt,
            ended_at: dragInteraction.currentEndsAt,
          });
        }
        await refreshVisibleRange();
      }
    } finally {
      setDragInteraction((current) => current?.mode === 'move' ? null : current);
      movePointerDownRef.current = null;
    }
  }, [activeWorkspaceId, dragInteraction, refreshVisibleRange, updateEvent, updateScheduleBlock, updateTimeEntry]);

  const handleMoveDragEnd = useCallback(async () => {
    await commitMoveDrag();
  }, [commitMoveDrag]);

  const handleMoveDragCancel = useCallback(() => {
    setDragInteraction((current) => current?.mode === 'move' ? null : current);
    movePointerDownRef.current = null;
  }, []);

  const applyView = async (view: CalendarView, options?: { preserveLayout?: boolean }) => {
    const nextConfig: CalendarWidgetConfig = { ...calendarConfig, view };
    onConfigChange(nextConfig);

    const widget = workspaces.flatMap((workspace) => workspace.widgets).find((item) => item.id === widgetId);
    if (!widget?.layout || options?.preserveLayout) {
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

  const openCreateEditor = (itemType: 'event' | 'block' | 'time_entry', startsAt?: string, endsAt?: string, allDay = false) => {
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

  const handleCalendarScroll = () => {
    setIsScrolling(true);
    if (scrollHideTimerRef.current) {
      window.clearTimeout(scrollHideTimerRef.current);
    }
    scrollHideTimerRef.current = window.setTimeout(() => {
      setIsScrolling(false);
      scrollHideTimerRef.current = null;
    }, 700);
  };

  const visibleEvents = snapshotHasLayer(calendarConfig, 'events') ? snapshot.events : [];
  const visibleDeadlines = snapshotHasLayer(calendarConfig, 'deadlines')
    ? buildCalendarDeadlinesFromTasks(visibleTasks, visibleRange.from, visibleRange.to)
    : [];
  const visibleEpicMilestones = snapshotHasLayer(calendarConfig, 'epics')
    ? buildEpicMilestones(
      presentedInitiatives,
      visibleRange.from,
      visibleRange.to,
      calendarConfig.filters.initiativeIds,
    )
    : [];
  const visibleScheduleBlocks = snapshotHasLayer(calendarConfig, 'planned')
    ? syncScheduleBlocksWithTasks(
      snapshot.schedule_blocks.filter((block) => visibleTaskIds.has(block.task_id)),
      visibleTaskById,
    )
    : [];
  const visibleTimeEntries = snapshotHasLayer(calendarConfig, 'tracked')
    ? syncTimeEntriesWithTasks(
      snapshot.time_entries.filter((entry) => trackedVisibleTaskIds.has(entry.task_id)),
      trackedVisibleTaskById,
    )
    : [];
  const openFocusDatePicker = () => {
    const input = dateInputRef.current;
    if (!input) {
      return;
    }

    const pickerInput = input as HTMLInputElement & { showPicker?: () => void };
    if (typeof pickerInput.showPicker === 'function') {
      pickerInput.showPicker();
      return;
    }

    input.click();
  };

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <section className="px-1 py-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div ref={viewMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsFilterMenuOpen(false);
                  setIsCreateMenuOpen(false);
                  setIsViewMenuOpen((current) => !current);
                }}
                className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.14em] text-[var(--text-primary)]"
                style={{
                  borderColor: 'var(--surface-border)',
                  background: 'var(--surface-1)',
                }}
              >
                View
                <ChevronDown size={14} className={`transition-transform ${isViewMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isViewMenuOpen ? (
                <div
                  className="absolute left-0 top-[calc(100%+0.55rem)] z-30 w-[280px] overflow-hidden rounded-[1.3rem] border p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.22)]"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 84%, var(--text-primary) 16%)',
                  }}
                >
                  <div className="border-b px-3 py-2" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                    <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">View</p>
                  </div>

                  <div className="p-1.5">
                    {VIEW_OPTIONS.map((option) => {
                      const active = option.id === calendarConfig.view;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            void applyView(option.id);
                            setIsViewMenuOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-[1rem] px-3 py-2.5 text-left text-sm transition hover:bg-[var(--surface-2)]"
                          style={active
                            ? {
                              background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
                              color: 'var(--text-primary)',
                            }
                            : {
                              color: 'var(--text-primary)',
                            }}
                        >
                          <span className="font-semibold">{option.label}</span>
                          {active ? <Check size={14} /> : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t px-3 py-2" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                    <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">Layers</p>
                  </div>

                  <div className="grid gap-1 p-1.5">
                    {CALENDAR_LAYERS.map((layer) => {
                      const active = calendarConfig.visibleLayers.includes(layer);
                      return (
                        <button
                          key={layer}
                          type="button"
                          onClick={() => toggleLayer(layer)}
                          className="flex w-full items-center justify-between rounded-[1rem] px-3 py-2.5 text-left text-sm transition hover:bg-[var(--surface-2)]"
                          style={active
                            ? {
                              background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
                              color: 'var(--text-primary)',
                            }
                            : {
                              color: 'var(--text-primary)',
                            }}
                        >
                          <span>{LAYER_LABELS[layer]}</span>
                          {active ? <Check size={14} /> : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t px-3 py-2" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                    <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">Options</p>
                  </div>

                  <div className="grid gap-1 p-1.5">
                    <button
                      type="button"
                      onClick={() => onConfigChange({ ...calendarConfig, showWeekends: !calendarConfig.showWeekends })}
                      className="flex w-full items-center justify-between rounded-[1rem] px-3 py-2.5 text-left text-sm transition hover:bg-[var(--surface-2)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <span>Show weekends</span>
                      {calendarConfig.showWeekends ? <Check size={14} /> : null}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div ref={filterMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsViewMenuOpen(false);
                  setIsCreateMenuOpen(false);
                  setIsFilterMenuOpen((current) => !current);
                }}
                className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.14em] text-[var(--text-primary)]"
                style={{
                  borderColor: 'var(--surface-border)',
                  background: 'var(--surface-1)',
                }}
              >
                Filters
                <ChevronDown size={14} className={`transition-transform ${isFilterMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isFilterMenuOpen ? (
                <div
                  className="absolute left-0 top-[calc(100%+0.55rem)] z-30 w-[320px] overflow-hidden rounded-[1.3rem] border p-4 shadow-[0_18px_42px_rgba(0,0,0,0.22)]"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 84%, var(--text-primary) 16%)',
                  }}
                >
                  <div className="space-y-4">
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">Epics</p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">Filter deadline, planned and tracked layers by linked epic.</p>
                    </div>

                    <TaskListFilterDropdown
                      dropdownId={`calendar-epics-${widgetId}`}
                      menuTitle="Epics"
                      selectionMode="multiple"
                      emptyLabel="All epics"
                      items={epicFilterOptions}
                      selectedIds={calendarConfig.filters.initiativeIds}
                      onToggle={(initiativeId) => {
                        const nextIds = calendarConfig.filters.initiativeIds.includes(initiativeId)
                          ? calendarConfig.filters.initiativeIds.filter((item) => item !== initiativeId)
                          : [...calendarConfig.filters.initiativeIds, initiativeId];
                        onConfigChange({
                          ...calendarConfig,
                          filters: {
                            ...calendarConfig.filters,
                            initiativeIds: nextIds,
                          },
                        });
                      }}
                      label=""
                    />

                    <button
                      type="button"
                      onClick={() => onConfigChange({
                        ...calendarConfig,
                        filters: {
                          ...calendarConfig.filters,
                          includeCompletedTasks: !calendarConfig.filters.includeCompletedTasks,
                        },
                      })}
                      className="flex w-full items-center justify-between rounded-[1rem] border px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-2)]"
                      style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.04)' }}
                    >
                      <span>Include completed tasks</span>
                      {calendarConfig.filters.includeCompletedTasks ? <Check size={14} /> : null}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setFocusDate(shiftFocusDate(calendarConfig.view, calendarConfig.focusDate, -1))}
              className="rounded-full border p-2 text-[var(--text-primary)]"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
              aria-label="Previous range"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setFocusDate(null)}
              className="rounded-full border border-[rgba(255,255,255,0.1)] px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setFocusDate(shiftFocusDate(calendarConfig.view, calendarConfig.focusDate, 1))}
              className="rounded-full border p-2 text-[var(--text-primary)]"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
              aria-label="Next range"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={openFocusDatePicker}
              className="rounded-full border px-3 py-2 text-sm font-semibold text-[var(--text-primary)]"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
            >
              {calendarTitle}
            </button>
            <input
              ref={dateInputRef}
              type="date"
              value={toDateInput(calendarConfig.focusDate)}
              onChange={(event) => setFocusDate(event.target.value || null)}
              tabIndex={-1}
              aria-hidden="true"
              className="pointer-events-none absolute h-px w-px opacity-0"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div ref={createMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsViewMenuOpen(false);
                  setIsFilterMenuOpen(false);
                  setIsCreateMenuOpen((current) => !current);
                }}
                className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
                style={{
                  borderColor: 'var(--surface-border)',
                  background: 'var(--surface-1)',
                }}
              >
                <Plus size={14} />
                New
                <ChevronDown size={14} className={`transition-transform ${isCreateMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isCreateMenuOpen ? (
                <div
                  className="absolute right-0 top-[calc(100%+0.55rem)] z-30 w-[220px] overflow-hidden rounded-[1.3rem] border p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.22)]"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 84%, var(--text-primary) 16%)',
                  }}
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
                        openCreateEditor(action.id as 'event' | 'block' | 'time_entry');
                        setIsCreateMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-3 rounded-[1rem] px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-2)]"
                    >
                      <Plus size={14} />
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {calendarConfig.view !== 'month' ? (
              <div
                className="inline-flex items-center gap-1 rounded-full border px-2 py-1"
                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
              >
                <button
                  type="button"
                  onClick={() => setTimelineZoom(calendarConfig.timelineZoom - 0.25)}
                  disabled={calendarConfig.timelineZoom <= 1}
                  className="rounded-full p-1 text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                  aria-label="Zoom out timeline"
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineZoom(1)}
                  disabled={calendarConfig.timelineZoom === 1}
                  className="min-w-[3rem] rounded-full px-1 text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] disabled:cursor-default disabled:opacity-100"
                  aria-label="Reset timeline zoom to 100%"
                >
                  {Math.round(calendarConfig.timelineZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineZoom(calendarConfig.timelineZoom + 0.25)}
                  disabled={calendarConfig.timelineZoom >= 2.5}
                  className="rounded-full p-1 text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                  aria-label="Zoom in timeline"
                >
                  <Plus size={14} />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {calendarConfig.view === 'month' ? (
        <CalendarMonthView
          days={days}
          monthColumnCount={monthColumnCount}
          monthFocusDate={monthFocusDate}
          isScrolling={isScrolling}
          visibleEvents={visibleEvents}
          visibleDeadlines={visibleDeadlines}
          visibleEpicMilestones={visibleEpicMilestones}
          visibleScheduleBlocks={visibleScheduleBlocks}
          visibleTimeEntries={visibleTimeEntries}
          onOpenDay={(dayKey) => void applyView('three_day', { preserveLayout: true }).then(() => setFocusDate(dayKey))}
          onOpenEpic={(initiativeId) => openEpicEditModal(initiativeId)}
        />
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={handleMoveDragStart}
          onDragMove={handleMoveDragMove}
          onDragEnd={handleMoveDragEnd}
          onDragCancel={handleMoveDragCancel}
        >
          <CalendarTimedView
            days={days}
            isScrolling={isScrolling}
            scrollbarCompensation={scrollbarCompensation}
            dragInteraction={dragInteraction}
            visibleEvents={visibleEvents}
            visibleDeadlines={visibleDeadlines}
            visibleEpicMilestones={visibleEpicMilestones}
            visibleScheduleBlocks={visibleScheduleBlocks}
            visibleTimeEntries={visibleTimeEntries}
            hourHeight={hourHeight}
            timedGridRef={timedGridRef}
            timedScrollViewportRef={timedScrollViewportRef}
            onScroll={handleCalendarScroll}
            onOpenCreateEditor={openCreateEditor}
            onOpenEpic={(initiativeId) => openEpicEditModal(initiativeId)}
            onEditorStateChange={setEditorState}
            onDragInteractionChange={setDragInteraction}
            onMovePointerDown={handleMovePointerDown}
          />
        </DndContext>
      )}

      <CalendarEditorModal
        activeWorkspaceId={activeWorkspaceId}
        calendarConfig={calendarConfig}
        editorState={editorState}
        visibleTasks={visibleTasks}
        onClose={() => setEditorState(null)}
        onRefreshVisibleRange={async (range) => {
          await refreshVisibleRange(range);
        }}
        createEvent={createEvent}
        updateEvent={updateEvent}
        deleteEvent={deleteEvent}
        createScheduleBlock={createScheduleBlock}
        updateScheduleBlock={updateScheduleBlock}
        deleteScheduleBlock={deleteScheduleBlock}
        createTimeEntry={createTimeEntry}
        updateTimeEntry={updateTimeEntry}
        deleteTimeEntry={deleteTimeEntry}
      />
    </div>
  );
};
