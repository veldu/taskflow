export type CalendarView = 'day' | 'three_day' | 'week' | 'month';
export type CalendarVisibleLayer = 'events' | 'deadlines' | 'planned' | 'tracked' | 'epics';
export type EventStatus = 'confirmed' | 'cancelled';
export type TaskTimeEntrySource = 'tracker' | 'manual';
export type TaskScheduleBlockStatus = 'planned' | 'cancelled' | 'completed';
export type TaskScheduleBlockSource = 'manual' | 'ai' | 'drag_drop';
export type InitiativeStatus = 'active' | 'on_hold' | 'completed' | 'cancelled';

export interface EventEntity {
  id: string;
  workspace_id: string;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  timezone: string;
  color: string | null;
  location: string | null;
  status: EventStatus;
  created_at: string;
  updated_at: string;
}

export interface TaskTimeEntryEntity {
  id: string;
  workspace_id: string;
  task_id: string;
  task_title: string;
  initiative_id: string | null;
  started_at: string;
  ended_at: string | null;
  source: TaskTimeEntrySource;
  notes: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface TaskScheduleBlockEntity {
  id: string;
  workspace_id: string;
  task_id: string;
  task_title: string;
  initiative_id: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  status: TaskScheduleBlockStatus;
  source: TaskScheduleBlockSource;
  created_at: string;
  updated_at: string;
}

export interface DeadlineEntity {
  id: string;
  workspace_id: string;
  task_id: string;
  task_title: string;
  initiative_id: string | null;
  due_date: string;
  completed: boolean;
}

export interface InitiativeEntity {
  id: string;
  workspace_id: string;
  title: string;
  description: string;
  color: string | null;
  status: InitiativeStatus;
  target_date: string | null;
  progress: number;
  total_task_count: number;
  completed_task_count: number;
  total_estimate_minutes: number;
  total_tracked_minutes: number;
  created_at: string;
  updated_at: string;
}

export interface CalendarRangeSnapshot {
  events: EventEntity[];
  deadlines: DeadlineEntity[];
  schedule_blocks: TaskScheduleBlockEntity[];
  time_entries: TaskTimeEntryEntity[];
  active_time_entry: TaskTimeEntryEntity | null;
}
