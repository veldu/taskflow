// Ruta: /frontend/src/types/widget.ts

import type { WorkflowStateCategory } from './workflow';
import type { CalendarView, CalendarVisibleLayer } from './temporal';

export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type WidgetType = 'notes' | 'kanban' | 'checklist' | 'clock' | 'task_list' | 'tracker' | 'workflow_builder' | 'calendar';
export type RichTextHtml = string;

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
  minimized?: boolean;
  minimizedAt?: string | null;
}

export interface NotesWidgetConfig {
  // Persisted as TipTap-generated HTML.
  content: RichTextHtml;
  content_format: 'html';
}

export interface KanbanTaskTag {
  id: string;
  label: string;
  color: string;
}

export interface TaskWorkflowState {
  id: string;
  title: string;
  color: string;
  kind: 'pending' | 'active' | 'done' | 'cancelled';
}

export interface TaskWorkflow {
  id: string;
  column_order: string[];
  columns: Record<string, TaskWorkflowState>;
  completion_mode: KanbanCompletionMode;
}

export interface TaskEntity {
  id: string;
  workspace_id: string;
  board_widget_id: string;
  column_id: string;
  current_state_id: string;
  workflow_id: string;
  task_type_id: string | null;
  initiative_id: string | null;
  allowed_transition_state_ids: string[];
  title: string;
  // Contract target: rich text HTML, even if some UI flows still need migration in later phases.
  description: RichTextHtml;
  completed: boolean;
  due_date: string | null;
  tags: KanbanTaskTag[];
  estimate_minutes: number | null;
  tracked_minutes: number;
  workflow: TaskWorkflow;
  position: number;
  created_at: string;
  updated_at: string;
}

export type KanbanTaskEntity = TaskEntity;

export type KanbanCompletionMode = 'manual' | 'workflow_terminal';

export interface KanbanColumn {
  id: string;
  title: string;
  color: string;
  kind: 'pending' | 'active' | 'done' | 'cancelled';
}

export interface KanbanWidgetConfig {
  version: 6;
  workflowId?: string | null;
  completionMode?: KanbanCompletionMode;
  taskTypeIds: string[];
  columnOrder: string[];
  columns: Record<string, KanbanColumn>;
  tagCatalog: KanbanTaskTag[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export interface ChecklistWidgetConfig {
  version: 1;
  items: ChecklistItem[];
  showTodayTasks: boolean;
}

export type TaskCompletionFilter = 'all' | 'open' | 'completed';
export type TaskDateFilter = 'all' | 'overdue' | 'today' | 'this_week' | 'unscheduled';
export type TaskSortMode = 'updated_desc' | 'due_date_asc';

export interface TaskFilterConfig {
  workflowIds: string[];
  taskTypeIds: string[];
  stateTypes: WorkflowStateCategory[];
  stateId: string | null;
  tagIds: string[];
  completion: TaskCompletionFilter;
  date: TaskDateFilter;
}

export interface TaskListWidgetConfig {
  version: 4;
  filters: TaskFilterConfig;
  sort: TaskSortMode;
}

export interface TrackerWidgetConfig {
  version: 1;
}

export interface CalendarWidgetConfig {
  version: 1;
  view: CalendarView;
  focusDate: string | null;
  timelineZoom: number;
  visibleLayers: CalendarVisibleLayer[];
  filters: {
    workflowIds: string[];
    taskTypeIds: string[];
    includeCompletedTasks: boolean;
  };
  showWeekends: boolean;
}

export interface WorkflowBuilderWidgetConfig {
  version: 1;
  selectedWorkflowId: string | null;
}

export type ClockMode = 'current_time' | 'countdown' | 'stopwatch' | 'pomodoro';
export type PomodoroPhase = 'focus' | 'break';

export interface ClockWidgetConfig {
  version: 1;
  mode: ClockMode;
  countdownDurationMs: number;
  countdownTargetAt: string | null;
  countdownRunning: boolean;
  stopwatchElapsedMs: number;
  stopwatchStartedAt: string | null;
  stopwatchRunning: boolean;
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
  pomodoroPhase: PomodoroPhase;
  pomodoroTargetAt: string | null;
  pomodoroRunning: boolean;
  pomodoroCompletedCycles: number;
}

export interface WidgetInstance {
  id: string;
  type: WidgetType | string;
  name: string;
  config?: any;
  layout?: WidgetLayout; 
  
  // Opcional: si en el futuro quieres saber a qué workspace pertenece
  workspace_id?: string;
}
