import type { WidgetInstance, KanbanTaskEntity, TaskListWidgetConfig } from '../../types/widget';
import type { WorkflowEntity } from '../../types/workflow';
import type { WorkflowStateCategory } from '../../types/workflow';
import { createDefaultTaskFilters } from '../tasks/taskFilterUtils';
import type { TaskWorkflowSources } from '../workflows/workflowDefinition';
import type { TaskWorkflowDefinition } from '../workflows/workflowDefinition';
import { getResolvedBoardWorkflowId } from '../workflows/workflowDefinition';
import { getWorkflowStateForTask } from '../tasks/taskWorkflowUtils';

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

export type InitiativeOption = {
  id: string;
  label: string;
  color: string;
  description: string;
};

export type ActiveTaskListChip = {
  key: string;
  prefix: string;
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

export type CompletedDateMeta = {
  color: string;
  label: string;
};

export type StateCategoryMeta = {
  backgroundColor: string;
  borderColor: string;
  color: string;
  label: string;
};

export const createDefaultTaskListConfig = (): TaskListWidgetConfig => ({
  version: 6,
  filters: createDefaultTaskFilters(),
  sort: 'due_date_asc',
  display: {
    showCompleteButton: true,
    showState: true,
    showWorkflow: true,
    showTaskType: true,
    showDueDate: true,
    showEpic: true,
    showTags: true,
  },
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

const STATE_CATEGORY_ACCENTS: Record<WorkflowStateCategory, Omit<StateCategoryMeta, 'label'>> = {
  pending: {
    color: 'rgb(251, 191, 36)',
    borderColor: 'rgba(245,158,11,0.28)',
    backgroundColor: 'rgba(245,158,11,0.12)',
  },
  active: {
    color: 'rgb(96, 165, 250)',
    borderColor: 'rgba(59,130,246,0.28)',
    backgroundColor: 'rgba(59,130,246,0.12)',
  },
  done: {
    color: 'rgb(74, 222, 128)',
    borderColor: 'rgba(34,197,94,0.3)',
    backgroundColor: 'rgba(34,197,94,0.12)',
  },
  cancelled: {
    color: 'rgb(248, 113, 113)',
    borderColor: 'rgba(239,68,68,0.28)',
    backgroundColor: 'rgba(239,68,68,0.12)',
  },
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
    version: 6,
    filters: {
      workflowIds: Array.isArray(rawFilters?.workflowIds)
        ? rawFilters.workflowIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : (legacyBoardId ? [legacyBoardId] : []),
      taskTypeIds: Array.isArray(rawFilters?.taskTypeIds)
        ? rawFilters.taskTypeIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : [],
      initiativeIds: Array.isArray(rawFilters?.initiativeIds)
        ? rawFilters.initiativeIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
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
    sort: config.sort === 'created_desc'
      || config.sort === 'due_date_asc'
      ? config.sort
      : (config.sort === 'updated_desc' ? 'created_desc' : 'due_date_asc'),
    display: normalizeTaskListDisplay(config.display),
  };
};

const normalizeTaskListDisplay = (raw: unknown): TaskListWidgetConfig['display'] => {
  const bool = (val: unknown, fallback: boolean): boolean =>
    typeof val === 'boolean' ? val : fallback;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const d = raw as Record<string, unknown>;
    return {
      showCompleteButton: bool(d.showCompleteButton, true),
      showState: bool(d.showState, true),
      showWorkflow: bool(d.showWorkflow, true),
      showTaskType: bool(d.showTaskType, true),
      showDueDate: bool(d.showDueDate, true),
      showEpic: bool(d.showEpic, true),
      showTags: bool(d.showTags, true),
    };
  }
  return {
    showCompleteButton: true,
    showState: true,
    showWorkflow: true,
    showTaskType: true,
    showDueDate: true,
    showEpic: true,
    showTags: true,
  };
};

export const stripHtml = (value: string): string =>
  value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export const getBoardWorkflowId = (board: WidgetInstance): string =>
  getResolvedBoardWorkflowId(board.id, {
    version: 6,
    workflowId: (
      board.config
      && typeof board.config === 'object'
      && !Array.isArray(board.config)
      && typeof (board.config as Record<string, unknown>).workflowId === 'string'
    )
      ? ((board.config as Record<string, string>).workflowId || null)
      : null,
    completionMode: 'manual',
    taskTypeIds: [],
    columnOrder: [],
    columns: {},
    tagCatalog: [],
  });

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

export const getStateLabel = (
  task: KanbanTaskEntity,
  workflowSources?: TaskWorkflowSources,
): string =>
  getWorkflowStateForTask(task, workflowSources)?.title ?? 'State';

export const getStateColor = (
  task: KanbanTaskEntity,
  workflowSources?: TaskWorkflowSources,
): string =>
  getWorkflowStateForTask(task, workflowSources)?.color ?? '#94a3b8';

export const getStateCategoryMeta = (
  task: KanbanTaskEntity,
  workflowSources?: TaskWorkflowSources,
): StateCategoryMeta => {
  const category = getWorkflowStateForTask(task, workflowSources)?.kind ?? 'pending';
  return {
    label: STATE_TYPE_LABELS[category],
    ...STATE_CATEGORY_ACCENTS[category],
  };
};

export const toggleArrayValue = <T extends string>(values: T[], value: T): T[] =>
  values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];

export const hasActiveTaskFilters = (filters: TaskListWidgetConfig['filters']): boolean =>
  filters.workflowIds.length > 0
  || filters.taskTypeIds.length > 0
  || filters.initiativeIds.length > 0
  || filters.stateTypes.length > 0
  || Boolean(filters.stateId)
  || filters.tagIds.length > 0
  || filters.completion !== DEFAULT_TASK_FILTERS.completion
  || filters.date !== DEFAULT_TASK_FILTERS.date;

export const countActiveTaskFilters = (filters: TaskListWidgetConfig['filters']): number =>
  filters.workflowIds.length
  + filters.taskTypeIds.length
  + filters.initiativeIds.length
  + filters.stateTypes.length
  + (filters.stateId ? 1 : 0)
  + filters.tagIds.length
  + (filters.completion !== DEFAULT_TASK_FILTERS.completion ? 1 : 0)
  + (filters.date !== DEFAULT_TASK_FILTERS.date ? 1 : 0);

const NEUTRAL_DATE_STYLE = {
  color: 'var(--text-secondary)',
  borderColor: 'rgba(255,255,255,0.14)',
  backgroundColor: 'rgba(255,255,255,0.06)',
} as const;

const parseBackendDateTime = (value: string): number => {
  const trimmedValue = value.trim();
  const normalizedValue = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmedValue)
    ? trimmedValue
    : `${trimmedValue.replace(' ', 'T')}Z`;
  const parsedTimestamp = Date.parse(normalizedValue);

  if (Number.isFinite(parsedTimestamp)) {
    return parsedTimestamp;
  }

  return Date.parse(trimmedValue);
};

export const getDueDateMeta = (dueDate: string | null, completed = false): DueDateMeta | null => {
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
  const shortDate = targetDate.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  if (!completed && daysUntilDue < 0) {
    return {
      color: 'rgb(248, 113, 113)',
      borderColor: 'rgba(239,68,68,0.3)',
      backgroundColor: 'rgba(239,68,68,0.12)',
      label: `Overdue · ${shortDate}`,
    };
  }

  if (!completed && daysUntilDue === 0) {
    return {
      color: 'rgb(248, 113, 113)',
      borderColor: 'rgba(239,68,68,0.3)',
      backgroundColor: 'rgba(239,68,68,0.12)',
      label: 'Due today',
    };
  }

  return {
    ...NEUTRAL_DATE_STYLE,
    label: daysUntilDue === 1 ? 'Due tomorrow' : `Due ${shortDate}`,
  };
};

export const getCompletedDateMeta = (completedAt: string | null, completed = false): CompletedDateMeta | null => {
  if (!completed || !completedAt) {
    return null;
  }

  const timestamp = parseBackendDateTime(completedAt);
  if (!Number.isFinite(timestamp)) {
    return null;
  }

  const completedDate = new Date(timestamp);
  const shortDate = completedDate.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  return {
    color: 'rgb(74, 222, 128)',
    label: `Done ${shortDate}`,
  };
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

export const getSimpleTasksStateId = (workspaceId: string, stateSuffix: 'todo' | 'done'): string =>
  `${getSimpleTasksWorkflowId(workspaceId)}::${stateSuffix}`;

export const buildSimpleTasksWorkflowDefinition = (workspaceId: string): TaskWorkflowDefinition => {
  const todoStateId = getSimpleTasksStateId(workspaceId, 'todo');
  const doneStateId = getSimpleTasksStateId(workspaceId, 'done');

  return {
    columnOrder: [todoStateId, doneStateId],
    columns: {
      [todoStateId]: {
        id: todoStateId,
        title: 'To Do',
        color: '#64748b',
        kind: 'pending',
      },
      [doneStateId]: {
        id: doneStateId,
        title: 'Done',
        color: '#22c55e',
        kind: 'done',
      },
    },
    completionMode: 'workflow_terminal',
  };
};

export const buildSimpleTasksWorkflowEntity = (workspaceId: string): WorkflowEntity => {
  const workflowId = getSimpleTasksWorkflowId(workspaceId);
  const todoStateId = getSimpleTasksStateId(workspaceId, 'todo');
  const doneStateId = getSimpleTasksStateId(workspaceId, 'done');
  const now = new Date().toISOString();

  return {
    id: workflowId,
    workspace_id: workspaceId,
    name: 'Simple Tasks',
    mode: 'reusable',
    states: [
      {
        id: todoStateId,
        workflow_id: workflowId,
        name: 'To Do',
        color: '#64748b',
        position: 0,
        category: 'pending',
        created_at: now,
        updated_at: now,
      },
      {
        id: doneStateId,
        workflow_id: workflowId,
        name: 'Done',
        color: '#22c55e',
        position: 1,
        category: 'done',
        created_at: now,
        updated_at: now,
      },
    ],
    transitions: [
      {
        id: `${workflowId}::todo->done`,
        workflow_id: workflowId,
        from_state_id: todoStateId,
        to_state_id: doneStateId,
        created_at: now,
        updated_at: now,
      },
      {
        id: `${workflowId}::done->todo`,
        workflow_id: workflowId,
        from_state_id: doneStateId,
        to_state_id: todoStateId,
        created_at: now,
        updated_at: now,
      },
    ],
    created_at: now,
    updated_at: now,
  };
};
