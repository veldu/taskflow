// Ruta: /frontend/src/types/widget.ts

export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type WidgetType = 'notes' | 'kanban' | 'checklist' | 'clock' | 'task_list';
export type RichTextHtml = string;

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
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

export interface KanbanTaskEntity {
  id: string;
  workspace_id: string;
  board_widget_id: string;
  column_id: string;
  current_state_id: string;
  workflow_id: string;
  allowed_transition_state_ids: string[];
  title: string;
  // Contract target: rich text HTML, even if some UI flows still need migration in later phases.
  description: RichTextHtml;
  completed: boolean;
  due_date: string | null;
  tags: KanbanTaskTag[];
  position: number;
  created_at: string;
  updated_at: string;
}

export type KanbanCompletionMode = 'manual' | 'workflow_terminal';

export interface KanbanColumn {
  id: string;
  title: string;
  color: string;
  kind: 'pending' | 'active' | 'done' | 'cancelled';
}

export interface KanbanWidgetConfig {
  version: 5;
  workflowId?: string | null;
  completionMode?: KanbanCompletionMode;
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

export interface TaskListWidgetConfig {
  version: 1;
  boardId: string | null;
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

export interface WidgetInstance {
  id: string;
  type: WidgetType | string;
  name: string;
  config?: any;
  layout?: WidgetLayout; 
  
  // Opcional: si en el futuro quieres saber a qué workspace pertenece
  workspace_id?: string;
}
