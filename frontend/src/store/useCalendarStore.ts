import { create } from 'zustand';
import {
  createEventRequest,
  createScheduleBlockRequest,
  createTimeEntryRequest,
  deleteEventRequest,
  deleteScheduleBlockRequest,
  deleteTimeEntryRequest,
  fetchCalendarRange,
  updateEventRequest,
  updateScheduleBlockRequest,
  updateTimeEntryRequest,
} from '../features/temporal/temporalApi';
import type {
  CalendarRangeSnapshot,
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../types/temporal';
import { useTaskStore } from './useTaskStore';

type CalendarRangeCache = {
  workspaceId: string;
  rangeFrom: string;
  rangeTo: string;
  snapshot: CalendarRangeSnapshot;
  loadedAt: string;
};

type CalendarStore = {
  snapshotsByKey: Record<string, CalendarRangeCache>;
  loadingByKey: Record<string, boolean>;
  activeTimeEntryByWorkspace: Record<string, TaskTimeEntryEntity | null>;
  revisionByWorkspace: Record<string, number>;
  eventLookupByWorkspace: Record<string, Record<string, EventEntity>>;
  deletedEventIdsByWorkspace: Record<string, Record<string, true>>;
  loadCalendarRange: (workspaceId: string, rangeFrom: string, rangeTo: string, force?: boolean) => Promise<CalendarRangeSnapshot>;
  ensureTrackerBootstrap: (workspaceId: string) => Promise<void>;
  loadRecentTaskTimeline: (workspaceId: string, taskId: string) => Promise<TaskTimeEntryEntity[]>;
  invalidateWorkspaceCalendar: (workspaceId: string) => void;
  createEvent: (workspaceId: string, payload: Omit<EventEntity, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>) => Promise<EventEntity>;
  updateEvent: (workspaceId: string, eventId: string, payload: Partial<Omit<EventEntity, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>>) => Promise<EventEntity>;
  deleteEvent: (workspaceId: string, eventId: string) => Promise<void>;
  createScheduleBlock: (workspaceId: string, payload: {
    taskId: string;
    starts_at: string;
    ends_at: string;
    all_day: boolean;
    status: 'planned' | 'cancelled' | 'completed';
    source: 'manual' | 'ai' | 'drag_drop';
  }) => Promise<TaskScheduleBlockEntity>;
  updateScheduleBlock: (workspaceId: string, blockId: string, payload: Partial<{
    starts_at: string;
    ends_at: string;
    all_day: boolean;
    status: 'planned' | 'cancelled' | 'completed';
    source: 'manual' | 'ai' | 'drag_drop';
  }>) => Promise<TaskScheduleBlockEntity>;
  deleteScheduleBlock: (workspaceId: string, blockId: string) => Promise<void>;
  createTimeEntry: (workspaceId: string, payload: {
    taskId: string;
    started_at: string;
    ended_at?: string | null;
    source: 'tracker' | 'manual';
    notes?: string;
    metadata?: Record<string, unknown>;
  }) => Promise<TaskTimeEntryEntity>;
  updateTimeEntry: (workspaceId: string, entryId: string, payload: {
    started_at?: string;
    ended_at?: string | null;
    source?: 'tracker' | 'manual';
    notes?: string;
    metadata?: Record<string, unknown>;
  }) => Promise<TaskTimeEntryEntity>;
  deleteTimeEntry: (workspaceId: string, entryId: string) => Promise<void>;
};

const getRangeKey = (workspaceId: string, rangeFrom: string, rangeTo: string): string =>
  `${workspaceId}:${rangeFrom}:${rangeTo}`;

const startOfDay = (value: Date): Date => new Date(value.getFullYear(), value.getMonth(), value.getDate());
const endOfDay = (value: Date): Date => new Date(value.getFullYear(), value.getMonth(), value.getDate() + 1);

export const useCalendarStore = create<CalendarStore>()((set, get) => ({
  snapshotsByKey: {},
  loadingByKey: {},
  activeTimeEntryByWorkspace: {},
  revisionByWorkspace: {},
  eventLookupByWorkspace: {},
  deletedEventIdsByWorkspace: {},

  loadCalendarRange: async (workspaceId, rangeFrom, rangeTo, force = false) => {
    const cacheKey = getRangeKey(workspaceId, rangeFrom, rangeTo);
    const cached = get().snapshotsByKey[cacheKey];
    if (!force && cached) {
      return cached.snapshot;
    }

    set((state) => ({
      loadingByKey: {
        ...state.loadingByKey,
        [cacheKey]: true,
      },
    }));

    try {
      const snapshot = await fetchCalendarRange(workspaceId, rangeFrom, rangeTo);
      set((state) => ({
        snapshotsByKey: {
          ...state.snapshotsByKey,
          [cacheKey]: {
            workspaceId,
            rangeFrom,
            rangeTo,
            snapshot,
            loadedAt: new Date().toISOString(),
          },
        },
        loadingByKey: {
          ...state.loadingByKey,
          [cacheKey]: false,
        },
        activeTimeEntryByWorkspace: {
          ...state.activeTimeEntryByWorkspace,
          [workspaceId]: snapshot.active_time_entry,
        },
        eventLookupByWorkspace: {
          ...state.eventLookupByWorkspace,
          [workspaceId]: {
            ...(state.eventLookupByWorkspace[workspaceId] ?? {}),
            ...Object.fromEntries(snapshot.events.map((event) => [event.id, event])),
          },
        },
        deletedEventIdsByWorkspace: {
          ...state.deletedEventIdsByWorkspace,
          [workspaceId]: Object.fromEntries(
            Object.entries(state.deletedEventIdsByWorkspace[workspaceId] ?? {})
              .filter(([eventId]) => !snapshot.events.some((event) => event.id === eventId)),
          ),
        },
      }));
      return snapshot;
    } catch (error) {
      console.error('Error cargando snapshot de calendario', error);
      set((state) => ({
        loadingByKey: {
          ...state.loadingByKey,
          [cacheKey]: false,
        },
      }));
      throw error;
    }
  },

  ensureTrackerBootstrap: async (workspaceId) => {
    const now = new Date();
    await get().loadCalendarRange(
      workspaceId,
      startOfDay(now).toISOString(),
      endOfDay(now).toISOString(),
      true,
    );
  },

  loadRecentTaskTimeline: async (workspaceId, taskId) => {
    const now = new Date();
    const rangeFrom = new Date(now);
    rangeFrom.setDate(rangeFrom.getDate() - 30);
    const rangeTo = new Date(now);
    rangeTo.setDate(rangeTo.getDate() + 7);
    const snapshot = await get().loadCalendarRange(workspaceId, rangeFrom.toISOString(), rangeTo.toISOString(), true);
    return snapshot.time_entries
      .filter((entry) => entry.task_id === taskId)
      .sort((left, right) => right.started_at.localeCompare(left.started_at));
  },

  invalidateWorkspaceCalendar: (workspaceId) => {
    set((state) => ({
      snapshotsByKey: Object.fromEntries(
        Object.entries(state.snapshotsByKey).filter(([, value]) => value.workspaceId !== workspaceId),
      ),
      revisionByWorkspace: {
        ...state.revisionByWorkspace,
        [workspaceId]: (state.revisionByWorkspace[workspaceId] ?? 0) + 1,
      },
    }));
  },

  createEvent: async (workspaceId, payload) => {
    const event = await createEventRequest(workspaceId, payload);
    get().invalidateWorkspaceCalendar(workspaceId);
    set((state) => ({
      eventLookupByWorkspace: {
        ...state.eventLookupByWorkspace,
        [workspaceId]: {
          ...(state.eventLookupByWorkspace[workspaceId] ?? {}),
          [event.id]: event,
        },
      },
      deletedEventIdsByWorkspace: {
        ...state.deletedEventIdsByWorkspace,
        [workspaceId]: Object.fromEntries(
          Object.entries(state.deletedEventIdsByWorkspace[workspaceId] ?? {}).filter(([eventId]) => eventId !== event.id),
        ),
      },
    }));
    return event;
  },

  updateEvent: async (workspaceId, eventId, payload) => {
    const event = await updateEventRequest(eventId, payload);
    get().invalidateWorkspaceCalendar(workspaceId);
    set((state) => ({
      eventLookupByWorkspace: {
        ...state.eventLookupByWorkspace,
        [workspaceId]: {
          ...(state.eventLookupByWorkspace[workspaceId] ?? {}),
          [event.id]: event,
        },
      },
    }));
    return event;
  },

  deleteEvent: async (workspaceId, eventId) => {
    await deleteEventRequest(eventId);
    get().invalidateWorkspaceCalendar(workspaceId);
    set((state) => {
      const nextEventLookup = { ...(state.eventLookupByWorkspace[workspaceId] ?? {}) };
      delete nextEventLookup[eventId];

      return {
        eventLookupByWorkspace: {
          ...state.eventLookupByWorkspace,
          [workspaceId]: nextEventLookup,
        },
        deletedEventIdsByWorkspace: {
          ...state.deletedEventIdsByWorkspace,
          [workspaceId]: {
            ...(state.deletedEventIdsByWorkspace[workspaceId] ?? {}),
            [eventId]: true,
          },
        },
      };
    });
  },

  createScheduleBlock: async (workspaceId, payload) => {
    const block = await createScheduleBlockRequest(payload.taskId, {
      starts_at: payload.starts_at,
      ends_at: payload.ends_at,
      all_day: payload.all_day,
      status: payload.status,
      source: payload.source,
    });
    get().invalidateWorkspaceCalendar(workspaceId);
    return block;
  },

  updateScheduleBlock: async (workspaceId, blockId, payload) => {
    const block = await updateScheduleBlockRequest(blockId, payload);
    get().invalidateWorkspaceCalendar(workspaceId);
    return block;
  },

  deleteScheduleBlock: async (workspaceId, blockId) => {
    await deleteScheduleBlockRequest(blockId);
    get().invalidateWorkspaceCalendar(workspaceId);
  },

  createTimeEntry: async (workspaceId, payload) => {
    const entry = await createTimeEntryRequest(payload.taskId, {
      started_at: payload.started_at,
      ended_at: payload.ended_at,
      source: payload.source,
      notes: payload.notes,
      metadata: payload.metadata,
    });
    get().invalidateWorkspaceCalendar(workspaceId);
    set((state) => ({
      activeTimeEntryByWorkspace: {
        ...state.activeTimeEntryByWorkspace,
        [workspaceId]: entry.ended_at ? null : entry,
      },
    }));
    await useTaskStore.getState().loadWorkspaceTasks(workspaceId, true);
    return entry;
  },

  updateTimeEntry: async (workspaceId, entryId, payload) => {
    const entry = await updateTimeEntryRequest(entryId, payload);
    get().invalidateWorkspaceCalendar(workspaceId);
    set((state) => ({
      activeTimeEntryByWorkspace: {
        ...state.activeTimeEntryByWorkspace,
        [workspaceId]: entry.ended_at ? null : entry,
      },
    }));
    await useTaskStore.getState().loadWorkspaceTasks(workspaceId, true);
    return entry;
  },

  deleteTimeEntry: async (workspaceId, entryId) => {
    await deleteTimeEntryRequest(entryId);
    get().invalidateWorkspaceCalendar(workspaceId);
    set((state) => ({
      activeTimeEntryByWorkspace: {
        ...state.activeTimeEntryByWorkspace,
        [workspaceId]: null,
      },
    }));
    await useTaskStore.getState().loadWorkspaceTasks(workspaceId, true);
  },
}));
