import type { WidgetInstance, KanbanTaskEntity, TaskListWidgetConfig } from '../../types/widget';
import type { WorkflowStateCategory } from '../../types/workflow';
import { createDefaultTaskFilters } from '../tasks/taskFilterUtils';
import { getWorkflowColumnsForTask } from '../tasks/taskWorkflowUtils';

export type WorkflowOption = {
  id: string;
  label: string;
};

export type CreateDestinationOption = {
  id: string;
  label: string;
  group: 'simple_board' | 'workflow';
};

export type StateOption = {
  id: string;
  label: string;
  color: string;
};

export type StateTypeOption = {
  id: WorkflowStateCategory;
  label: string;
};

export type TagOption = {
  id: string;
  label: string;
  color: string;
};

export type TaskTypeOption = {
  id: string;
  label: string;
  color: string;
  icon: string;
};

export type ActiveTaskListChip = {
  key: string;
  label: string;
  tone: 'search' | 'focus' | 'filter';
  onRemove: () => void;
};

export type CreateWorkflowResolutionSource =
  | 'manual_board'
  | 'manual_workflow'
  | 'task_type'
  | 'filter'
  | 'focus'
  | 'default_board'
  | 'default_simple_workspace';

export type CreateWorkflowContext = {
  id: string;
  label: string;
  source: CreateWorkflowResolutionSource;
};

export type DueDateMeta = {
  color: string;
  borderColor: string;
  backgroundColor: string;
  label: string;
};

export const createDefaultTaskListConfig = (): TaskListWidgetConfig => ({
  version: 4,
  filters: createDefaultTaskFilters(),
  sort: 'due_date_asc',
});

export const DEFAULT_TASK_LIST_CONFIG = createDefaultTaskListConfig();
export const DEFAULT_TASK_FILTERS = createDefaultTaskFilters();
export const SIMPLE_TASKS_WORKFLOW_SUFFIX = '::simple-tasks';

export const COMPLETION_FILTER_LABELS: Record<TaskListWidgetConfig['filters']['completion'], string> = {
  all: 'All tasks',
  open: 'Open only',
  completed: 'Completed only',
};

export const DATE_FILTER_LABELS: Record<TaskListWidgetConfig['filters']['date'], string> = {
  all: 'All dates',
  overdue: 'Overdue',
  today: 'Today',
  this_week: 'This Week',
  unscheduled: 'Unscheduled',
};

export const STATE_TYPE_LABELS: Record<WorkflowStateCategory, string> = {
  pending: 'Pending',
  active: 'Active',
  done: 'Done',
  cancelled: 'Cancelled',
};

export const normalizeTaskListConfig = (rawConfig: unknown): TaskListWidgetConfig => {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return createDefaultTaskListConfig();
  }

  const config = rawConfig as Record<string, unknown>;
  const legacyBoardId = typeof config.boardId === 'string' && config.boardId ? config.boardId : null;
  const legacyShowCompleted = typeof config.showCompleted === 'boolean' ? config.showCompleted : true;
  const rawFilters = config.filters && typeof config.filters === 'object' && !Array.isArray(config.filters)
    ? config.filters as Record<string, unknown>
    : null;

  return {
    version: 4,
    filters: {
      workflowIds: Array.isArray(rawFilters?.workflowIds)
        ? rawFilters.workflowIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : (legacyBoardId ? [legacyBoardId] : []),
      taskTypeIds: Array.isArray(rawFilters?.taskTypeIds)
        ? rawFilters.taskTypeIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : [],
      stateTypes: Array.isArray(rawFilters?.stateTypes)
        ? rawFilters.stateTypes.filter((value): value is WorkflowStateCategory =>
          value === 'pending' || value === 'active' || value === 'done' || value === 'cancelled')
        : [],
      stateId: typeof rawFilters?.stateId === 'string' && rawFilters.stateId.length > 0
        ? rawFilters.stateId
        : (
          Array.isArray(rawFilters?.stateIds)
          ? rawFilters.stateIds.find((value): value is string => typeof value === 'string' && value.length > 0) ?? null
          : null
        ),
      tagIds: Array.isArray(rawFilters?.tagIds)
        ? rawFilters.tagIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : [],
      completion: rawFilters?.completion === 'open' || rawFilters?.completion === 'completed' || rawFilters?.completion === 'all'
        ? rawFilters.completion
        : (legacyShowCompleted ? 'all' : 'open'),
      date: rawFilters?.date === 'overdue' || rawFilters?.date === 'today' || rawFilters?.date === 'this_week' || rawFilters?.date === 'unscheduled' || rawFilters?.date === 'all'
        ? rawFilters.date
        : 'all',
    },
    sort: config.sort === 'updated_desc' || config.sort === 'due_date_asc'
      ? config.sort
      : 'due_date_asc',
  };
};

export const stripHtml = (value: string): string =>
  value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export const getBoardWorkflowId = (board: WidgetInstance): string => {
  const rawConfig = board.config;
  if (
    rawConfig
    && typeof rawConfig === 'object'
    && !Array.isArray(rawConfig)
    && typeof (rawConfig as Record<string, unknown>).workflowId === 'string'
    && (rawConfig as Record<string, string>).workflowId
  ) {
    return (rawConfig as Record<string, string>).workflowId;
  }

  return board.id;
};

export const isSimpleKanbanBoard = (board: WidgetInstance): boolean => {
  if (board.type !== 'kanban') {
    return false;
  }

  const rawConfig = board.config;
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return true;
  }

  const workflowId = (rawConfig as Record<string, unknown>).workflowId;
  return !(typeof workflowId === 'string' && workflowId.trim());
};

export const getStateLabel = (task: KanbanTaskEntity): string => {
  const columns = getWorkflowColumnsForTask(task);
  return columns[task.current_state_id]?.title ?? 'State';
};

export const getStateColor = (task: KanbanTaskEntity): string => {
  const columns = getWorkflowColumnsForTask(task);
  return columns[task.current_state_id]?.color ?? '#94a3b8';
};

export const toggleArrayValue = <T extends string>(values: T[], value: T): T[] =>
  values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];

export const hasActiveTaskFilters = (filters: TaskListWidgetConfig['filters']): boolean =>
  filters.workflowIds.length > 0
  || filters.taskTypeIds.length > 0
  || filters.stateTypes.length > 0
  || Boolean(filters.stateId)
  || filters.tagIds.length > 0
  || filters.completion !== DEFAULT_TASK_FILTERS.completion
  || filters.date !== DEFAULT_TASK_FILTERS.date;

export const countActiveTaskFilters = (filters: TaskListWidgetConfig['filters']): number =>
  filters.workflowIds.length
  + filters.taskTypeIds.length
  + filters.stateTypes.length
  + (filters.stateId ? 1 : 0)
  + filters.tagIds.length
  + (filters.completion !== DEFAULT_TASK_FILTERS.completion ? 1 : 0)
  + (filters.date !== DEFAULT_TASK_FILTERS.date ? 1 : 0);

export const getDueDateMeta = (dueDate: string | null): DueDateMeta | null => {
  if (!dueDate) {
    return null;
  }

  const today = new Date();
  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [year, month, day] = dueDate.split('-').map(Number);
  if (!year || !month || !day) {
    return null;
  }

  const targetDate = new Date(year, month - 1, day);
  const daysUntilDue = Math.floor((targetDate.getTime() - todayDate.getTime()) / 86_400_000);

  if (daysUntilDue <= 0) {
    return {
      color: 'rgb(var(--accent-r), var(--accent-g), var(--accent-b))',
      borderColor: 'rgba(var(--accent-r), var(--accent-g), var(--accent-b), 0.9)',
      backgroundColor: 'var(--accent-soft-bg)',
      label: targetDate.toLocaleDateString(),
    };
  }

  return {
    color: 'var(--text-secondary)',
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    label: targetDate.toLocaleDateString(),
  };
};

const getInitials = (label: string): string => {
  const trimmedLabel = label.trim();
  if (!trimmedLabel) {
    return 'TL';
  }

  const parts = trimmedLabel.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
};

export const getTaskTypeVisualToken = (label: string, icon: string): string => {
  const trimmedIcon = icon.trim();
  if (!trimmedIcon) {
    return getInitials(label);
  }

  const looksSymbolic = /[^a-z0-9]/i.test(trimmedIcon);
  if (trimmedIcon.length <= 2 && looksSymbolic) {
    return trimmedIcon;
  }

  if (trimmedIcon.length === 1) {
    return trimmedIcon.toUpperCase();
  }

  return getInitials(label);
};

export const getCreateWorkflowSourceLabel = (source: CreateWorkflowResolutionSource): string => {
  if (source === 'manual_board') {
    return 'Manual board';
  }

  if (source === 'manual_workflow') {
    return 'Manual workflow';
  }

  if (source === 'task_type') {
    return 'From type';
  }

  if (source === 'filter') {
    return 'From filter';
  }

  if (source === 'focus') {
    return 'From focus';
  }

  if (source === 'default_board') {
    return 'Default board';
  }

  return 'Default simple';
};

export const getSimpleTasksWorkflowId = (workspaceId: string): string =>
  `${workspaceId}${SIMPLE_TASKS_WORKFLOW_SUFFIX}`;
