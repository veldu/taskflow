// Ruta: /frontend/src/types/widget.ts

import type { WorkflowStateCategory } from './workflow';
import type { CalendarView, CalendarVisibleLayer } from './temporal';
import type { EventEntity, InitiativeEntity, TaskTimeEntryEntity } from './temporal';
import type { TaskTypeEntity } from './taskType';
import type { WorkflowEntity } from './workflow';

export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type WidgetType = 'notes' | 'kanban' | 'checklist' | 'clock' | 'task_list' | 'tracker' | 'workflow_builder' | 'calendar' | 'epic_overview';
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
  completed_at: string | null;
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
export type KanbanWorkflowBinding = 'local' | 'shared';

export interface KanbanColumn {
  id: string;
  title: string;
  color: string;
  kind: 'pending' | 'active' | 'done' | 'cancelled';
}

export interface KanbanWidgetConfig {
  version: 6;
  workflowId?: string | null;
  workflowBinding?: KanbanWorkflowBinding;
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
export type TaskSortMode = 'created_desc' | 'due_date_asc';

export interface TaskFilterConfig {
  workflowIds: string[];
  taskTypeIds: string[];
  initiativeIds: string[];
  stateTypes: WorkflowStateCategory[];
  stateId: string | null;
  tagIds: string[];
  completion: TaskCompletionFilter;
  date: TaskDateFilter;
}

export interface TaskListDisplayConfig {
  showCompleteButton: boolean;
  showState: boolean;
  showWorkflow: boolean;
  showTaskType: boolean;
  showDueDate: boolean;
  showEpic: boolean;
  showTags: boolean;
}

export interface TaskListWidgetConfig {
  version: 6;
  filters: TaskFilterConfig;
  sort: TaskSortMode;
  display: TaskListDisplayConfig;
}

export interface TrackerWidgetConfig {
  version: 1;
  focusNote?: string;
  selectedTaskId?: string | null;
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
    initiativeIds: string[];
    includeCompletedTasks: boolean;
  };
  showWeekends: boolean;
}

export interface WorkflowBuilderWidgetConfig {
  version: 1;
  selectedWorkflowId: string | null;
}

export interface EpicWidgetConfig {
  version: 1;
  showCompleted: boolean;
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

export type WidgetConfig =
  | NotesWidgetConfig
  | KanbanWidgetConfig
  | ChecklistWidgetConfig
  | TaskListWidgetConfig
  | TrackerWidgetConfig
  | CalendarWidgetConfig
  | WorkflowBuilderWidgetConfig
  | ClockWidgetConfig
  | EpicWidgetConfig;

export type WidgetConfigRecord = Record<string, unknown>;
export type WidgetConfigUpdate = object;

export interface WidgetInstance {
  id: string;
  type: WidgetType | string;
  name: string;
  config?: WidgetConfigUpdate;
  layout?: WidgetLayout;
  workspace_id?: string;
  page_id?: string | null;
}

export interface AIOperationPatch extends WidgetConfigRecord {
  task?: KanbanTaskEntity;
  task_id?: string;
  initiative?: InitiativeEntity;
  initiative_id?: string;
  workflow?: WorkflowEntity;
  workflow_id?: string;
  task_type?: TaskTypeEntity;
  task_type_id?: string;
  event?: EventEntity;
  event_id?: string;
  entry?: TaskTimeEntryEntity;
  active_time_entry?: TaskTimeEntryEntity | null;
  type?: string;
  title?: string;
  config?: WidgetConfigRecord;
  layout?: WidgetLayout | Partial<WidgetLayout>;
  content?: string;
  target_type?: string;
}

export interface AIMutation {
  operation: string;
  widget_id: string;
  patch: AIOperationPatch;
}

export interface AICommandResponse {
  status: string;
  mutations?: AIMutation[];
  error_message?: string;
  ai_message?: string;
}
