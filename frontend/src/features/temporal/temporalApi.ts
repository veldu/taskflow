import { apiRequest } from '../../lib/apiClient';
import type {
  CalendarRangeSnapshot,
  EventEntity,
  InitiativeEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';

type InitiativeListResponse = {
  initiatives: InitiativeEntity[];
};

export const fetchCalendarRange = async (
  workspaceId: string,
  rangeFrom: string,
  rangeTo: string,
): Promise<CalendarRangeSnapshot> => (
  apiRequest<CalendarRangeSnapshot>(
    `/calendar/workspaces/${workspaceId}?from=${encodeURIComponent(rangeFrom)}&to=${encodeURIComponent(rangeTo)}`,
  )
);

export const createEventRequest = async (
  workspaceId: string,
  payload: Omit<EventEntity, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>,
): Promise<EventEntity> => (
  apiRequest<EventEntity>(`/events/workspaces/${workspaceId}`, {
    method: 'POST',
    body: payload,
  })
);

export const updateEventRequest = async (
  eventId: string,
  payload: Partial<Omit<EventEntity, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>>,
): Promise<EventEntity> => (
  apiRequest<EventEntity>(`/events/${eventId}`, {
    method: 'PATCH',
    body: payload,
  })
);

export const deleteEventRequest = async (eventId: string): Promise<void> => (
  apiRequest<void>(`/events/${eventId}`, { method: 'DELETE' })
);

export const createTimeEntryRequest = async (
  taskId: string,
  payload: {
    started_at: string;
    ended_at?: string | null;
    source: 'tracker' | 'manual';
    notes?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<TaskTimeEntryEntity> => (
  apiRequest<TaskTimeEntryEntity>(`/tasks/${taskId}/time-entries`, {
    method: 'POST',
    body: payload,
  })
);

export const updateTimeEntryRequest = async (
  entryId: string,
  payload: {
    started_at?: string;
    ended_at?: string | null;
    source?: 'tracker' | 'manual';
    notes?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<TaskTimeEntryEntity> => (
  apiRequest<TaskTimeEntryEntity>(`/time-entries/${entryId}`, {
    method: 'PATCH',
    body: payload,
  })
);

export const deleteTimeEntryRequest = async (entryId: string): Promise<void> => (
  apiRequest<void>(`/time-entries/${entryId}`, { method: 'DELETE' })
);

export const createScheduleBlockRequest = async (
  taskId: string,
  payload: {
    starts_at: string;
    ends_at: string;
    all_day: boolean;
    status: 'planned' | 'cancelled' | 'completed';
    source: 'manual' | 'ai' | 'drag_drop';
  },
): Promise<TaskScheduleBlockEntity> => (
  apiRequest<TaskScheduleBlockEntity>(`/tasks/${taskId}/schedule-blocks`, {
    method: 'POST',
    body: payload,
  })
);

export const updateScheduleBlockRequest = async (
  blockId: string,
  payload: Partial<{
    starts_at: string;
    ends_at: string;
    all_day: boolean;
    status: 'planned' | 'cancelled' | 'completed';
    source: 'manual' | 'ai' | 'drag_drop';
  }>,
): Promise<TaskScheduleBlockEntity> => (
  apiRequest<TaskScheduleBlockEntity>(`/task-schedule-blocks/${blockId}`, {
    method: 'PATCH',
    body: payload,
  })
);

export const deleteScheduleBlockRequest = async (blockId: string): Promise<void> => (
  apiRequest<void>(`/task-schedule-blocks/${blockId}`, { method: 'DELETE' })
);

export const fetchWorkspaceInitiatives = async (workspaceId: string): Promise<InitiativeEntity[]> => (
  (await apiRequest<InitiativeListResponse>(`/initiatives/workspaces/${workspaceId}`)).initiatives
);

export const createInitiativeRequest = async (
  workspaceId: string,
  payload: {
    title: string;
    description?: string;
    color?: string | null;
    status?: 'active' | 'on_hold' | 'completed' | 'cancelled';
    target_date?: string | null;
  },
): Promise<InitiativeEntity> => (
  apiRequest<InitiativeEntity>(`/initiatives/workspaces/${workspaceId}`, {
    method: 'POST',
    body: payload,
  })
);

export const updateInitiativeRequest = async (
  initiativeId: string,
  payload: {
    title?: string;
    description?: string;
    color?: string | null;
    status?: 'active' | 'on_hold' | 'completed' | 'cancelled';
    target_date?: string | null;
  },
): Promise<InitiativeEntity> => (
  apiRequest<InitiativeEntity>(`/initiatives/${initiativeId}`, {
    method: 'PATCH',
    body: payload,
  })
);

export const deleteInitiativeRequest = async (initiativeId: string): Promise<void> => (
  apiRequest<void>(`/initiatives/${initiativeId}`, { method: 'DELETE' })
);
