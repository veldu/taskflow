import React, { useMemo, useState } from 'react';
import { Check, Circle, Plus } from 'lucide-react';
import type { KanbanTaskEntity, TaskListWidgetConfig, WidgetInstance } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { canToggleTaskCompletion, getWorkflowColumnsForTask, isTaskCompleted } from '../tasks/taskWorkflowUtils';
import { applyTaskFilters, createDefaultTaskFilters, searchTasks, sortTasks } from '../tasks/taskFilterUtils';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';

interface TaskListWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
}

const DEFAULT_CONFIG: TaskListWidgetConfig = {
  version: 3,
  filters: createDefaultTaskFilters(),
  sort: 'due_date_asc',
};
const DEFAULT_FILTERS = createDefaultTaskFilters();

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
const EMPTY_WIDGETS: WidgetInstance[] = [];
const COMPLETION_FILTER_LABELS: Record<TaskListWidgetConfig['filters']['completion'], string> = {
  all: 'All tasks',
  open: 'Open only',
  completed: 'Completed only',
};
const DATE_FILTER_LABELS: Record<TaskListWidgetConfig['filters']['date'], string> = {
  all: 'All dates',
  overdue: 'Overdue',
  today: 'Today',
  this_week: 'This Week',
  unscheduled: 'Unscheduled',
};

type WorkflowOption = {
  id: string;
  label: string;
};

type StateOption = {
  id: string;
  label: string;
  color: string;
};

type TagOption = {
  id: string;
  label: string;
  color: string;
};

type TaskTypeOption = {
  id: string;
  label: string;
  color: string;
  icon: string;
};

const normalizeTaskListConfig = (rawConfig: unknown): TaskListWidgetConfig => {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return DEFAULT_CONFIG;
  }

  const config = rawConfig as Record<string, unknown>;
  const legacyBoardId = typeof config.boardId === 'string' && config.boardId ? config.boardId : null;
  const legacyShowCompleted = typeof config.showCompleted === 'boolean' ? config.showCompleted : true;
  const rawFilters = config.filters && typeof config.filters === 'object' && !Array.isArray(config.filters)
    ? config.filters as Record<string, unknown>
    : null;

  return {
    version: 3,
    filters: {
      workflowIds: Array.isArray(rawFilters?.workflowIds)
        ? rawFilters.workflowIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : (legacyBoardId ? [legacyBoardId] : []),
      taskTypeIds: Array.isArray(rawFilters?.taskTypeIds)
        ? rawFilters.taskTypeIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : [],
      stateIds: Array.isArray(rawFilters?.stateIds)
        ? rawFilters.stateIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : [],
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

const stripHtml = (value: string): string =>
  value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const getBoardWorkflowId = (board: NonNullable<ReturnType<typeof useWorkspaceStore.getState>['workspaces'][number]>['widgets'][number]): string => {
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

const getStateLabel = (task: KanbanTaskEntity): string => {
  const columns = getWorkflowColumnsForTask(task);
  return columns[task.current_state_id]?.title ?? 'State';
};

const getStateColor = (task: KanbanTaskEntity): string => {
  const columns = getWorkflowColumnsForTask(task);
  return columns[task.current_state_id]?.color ?? '#94a3b8';
};

const filterTasksByWorkspaceFocus = (
  tasks: KanbanTaskEntity[],
  focusFilter: ReturnType<typeof useWorkspaceUIStore.getState>['taskFocusFilter'],
): KanbanTaskEntity[] => {
  if (!focusFilter) {
    return tasks;
  }

  if (focusFilter.type === 'workflow') {
    return tasks.filter((task) => task.workflow_id === focusFilter.value);
  }

  if (focusFilter.type === 'state') {
    return tasks.filter((task) => task.current_state_id === focusFilter.value);
  }

  return tasks.filter((task) => task.tags.some((tag) => tag.id === focusFilter.value));
};

const toggleArrayValue = (values: string[], value: string): string[] =>
  values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];

const hasActiveTaskFilters = (filters: TaskListWidgetConfig['filters']): boolean =>
  filters.workflowIds.length > 0
  || filters.taskTypeIds.length > 0
  || filters.stateIds.length > 0
  || filters.tagIds.length > 0
  || filters.completion !== DEFAULT_FILTERS.completion
  || filters.date !== DEFAULT_FILTERS.date;

const getDueDateMeta = (dueDate: string | null) => {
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

export const TaskListWidget: React.FC<TaskListWidgetProps> = ({ widgetId: _widgetId, config, onConfigChange }) => {
  const taskListConfig = useMemo(() => normalizeTaskListConfig(config), [config]);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceWidgets = useWorkspaceStore((state) => {
    if (!activeWorkspaceId) {
      return EMPTY_WIDGETS;
    }

    return state.workspaces.find((workspace) => workspace.id === activeWorkspaceId)?.widgets ?? EMPTY_WIDGETS;
  });
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const taskSearchQuery = useWorkspaceUIStore((state) => state.taskSearchQuery);
  const taskFocusFilter = useWorkspaceUIStore((state) => state.taskFocusFilter);
  const setTaskSearchQuery = useWorkspaceUIStore((state) => state.setTaskSearchQuery);
  const setTaskFocusFilter = useWorkspaceUIStore((state) => state.setTaskFocusFilter);
  const clearTaskFocus = useWorkspaceUIStore((state) => state.clearTaskFocus);
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const taskTypesLoading = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const taskTypesLoaded = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workflowsLoading = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const workflowsLoaded = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const createTask = useTaskStore((state) => state.createTask);
  const updateTask = useTaskStore((state) => state.updateTask);
  const workspaceTasks = activeWorkspaceId ? (tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS;
  const [createTitle, setCreateTitle] = useState('');
  const [selectedCreateTaskTypeId, setSelectedCreateTaskTypeId] = useState('');
  const [selectedCreateWorkflowId, setSelectedCreateWorkflowId] = useState('');
  const isWorkspaceDataLoading = Boolean(
    activeWorkspaceId
    && (
      tasksLoading
      || taskTypesLoading
      || workflowsLoading
      || !tasksLoaded
      || !taskTypesLoaded
      || !workflowsLoaded
    ),
  );

  const kanbanBoards = useMemo(
    () => workspaceWidgets.filter((item) => item.type === 'kanban'),
    [workspaceWidgets],
  );

  const workflowOptions = useMemo<WorkflowOption[]>(() => {
    const boardNameByWorkflowId = new Map<string, string>();
    kanbanBoards.forEach((board) => {
      boardNameByWorkflowId.set(getBoardWorkflowId(board), board.name);
    });
    const workflowNameById = new Map(workspaceWorkflows.map((workflow) => [workflow.id, workflow.name]));

    return Array.from(new Set(workspaceTasks.map((task) => task.workflow_id)))
      .map((workflowId) => ({
        id: workflowId,
        label: workflowNameById.get(workflowId) ?? boardNameByWorkflowId.get(workflowId) ?? `Workflow ${workflowId.slice(0, 8)}`,
      }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [kanbanBoards, workspaceTasks, workspaceWorkflows]);
  const workflowLabelById = useMemo(
    () => new Map(workflowOptions.map((workflow) => [workflow.id, workflow.label])),
    [workflowOptions],
  );
  const taskTypeOptions = useMemo<TaskTypeOption[]>(
    () => workspaceTaskTypes
      .map((taskType) => ({
        id: taskType.id,
        label: taskType.name,
        color: taskType.color,
        icon: taskType.icon,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [workspaceTaskTypes],
  );
  const taskTypeLabelById = useMemo(
    () => new Map(taskTypeOptions.map((taskType) => [taskType.id, taskType.label])),
    [taskTypeOptions],
  );
  const createWorkflowOptions = useMemo<WorkflowOption[]>(
    () => workspaceWorkflows
      .map((workflow) => ({
        id: workflow.id,
        label: workflow.name,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [workspaceWorkflows],
  );
  const filteredCreateTaskTypeId = taskListConfig.filters.taskTypeIds.length === 1 ? taskListConfig.filters.taskTypeIds[0] : '';
  const effectiveCreateTaskTypeId = selectedCreateTaskTypeId || filteredCreateTaskTypeId;
  const effectiveCreateTaskType = useMemo(
    () => workspaceTaskTypes.find((taskType) => taskType.id === effectiveCreateTaskTypeId) ?? null,
    [effectiveCreateTaskTypeId, workspaceTaskTypes],
  );
  const defaultCreateWorkflowId = effectiveCreateTaskType?.default_workflow_id ?? null;
  const focusedWorkflowId = taskFocusFilter?.type === 'workflow' ? taskFocusFilter.value : null;
  const filteredWorkflowId = taskListConfig.filters.workflowIds.length === 1 ? taskListConfig.filters.workflowIds[0] : null;
  const resolvedCreateWorkflowId = selectedCreateWorkflowId || defaultCreateWorkflowId || filteredWorkflowId || focusedWorkflowId || '';
  const resolvedCreateWorkflowLabel = createWorkflowOptions.find((workflow) => workflow.id === resolvedCreateWorkflowId)?.label
    ?? workflowLabelById.get(resolvedCreateWorkflowId)
    ?? null;

  const tasksForFacetOptions = useMemo(() => {
    return workspaceTasks.filter((task) => {
      if (taskListConfig.filters.workflowIds.length > 0 && !taskListConfig.filters.workflowIds.includes(task.workflow_id)) {
        return false;
      }

      if (taskListConfig.filters.taskTypeIds.length > 0 && (!task.task_type_id || !taskListConfig.filters.taskTypeIds.includes(task.task_type_id))) {
        return false;
      }

      return true;
    });
  }, [taskListConfig.filters.taskTypeIds, taskListConfig.filters.workflowIds, workspaceTasks]);

  const stateOptions = useMemo<StateOption[]>(() => {
    const stateMap = new Map<string, StateOption>();
    tasksForFacetOptions.forEach((task) => {
      const columns = getWorkflowColumnsForTask(task);
      const state = columns[task.current_state_id];
      if (!state || stateMap.has(state.id)) {
        return;
      }
      stateMap.set(state.id, {
        id: state.id,
        label: state.title,
        color: state.color,
      });
    });
    return Array.from(stateMap.values()).sort((left, right) => left.label.localeCompare(right.label));
  }, [tasksForFacetOptions]);

  const tagOptions = useMemo<TagOption[]>(() => {
    const tagMap = new Map<string, TagOption>();
    tasksForFacetOptions.forEach((task) => {
      task.tags.forEach((tag) => {
        if (tagMap.has(tag.id)) {
          return;
        }
        tagMap.set(tag.id, tag);
      });
    });
    return Array.from(tagMap.values()).sort((left, right) => left.label.localeCompare(right.label));
  }, [tasksForFacetOptions]);

  const filteredTasks = useMemo(() => {
    const widgetFilteredTasks = applyTaskFilters(workspaceTasks, taskListConfig.filters);
    const workspaceFocusedTasks = filterTasksByWorkspaceFocus(widgetFilteredTasks, taskFocusFilter);
    return sortTasks(
      searchTasks(workspaceFocusedTasks, taskSearchQuery),
      taskListConfig.sort,
    );
  }, [taskFocusFilter, taskListConfig.filters, taskListConfig.sort, taskSearchQuery, workspaceTasks]);
  const stateLabelById = useMemo(
    () => new Map(stateOptions.map((state) => [state.id, state.label])),
    [stateOptions],
  );
  const tagLabelById = useMemo(
    () => new Map(tagOptions.map((tag) => [tag.id, tag.label])),
    [tagOptions],
  );
  const hasActiveWorkspaceFocus = Boolean(taskSearchQuery.trim() || taskFocusFilter);
  const hasAnyActiveFilters = hasActiveWorkspaceFocus || hasActiveTaskFilters(taskListConfig.filters);
  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];

    if (taskSearchQuery.trim()) {
      chips.push({
        key: `search-${taskSearchQuery.trim().toLowerCase()}`,
        label: `Search: ${taskSearchQuery.trim()}`,
        onRemove: () => setTaskSearchQuery(''),
      });
    }

    if (taskFocusFilter) {
      chips.push({
        key: `focus-${taskFocusFilter.type}-${taskFocusFilter.value}`,
        label: `Focus: ${taskFocusFilter.label}`,
        onRemove: () => setTaskFocusFilter(null),
      });
    }

    taskListConfig.filters.workflowIds.forEach((workflowId) => {
      chips.push({
        key: `workflow-${workflowId}`,
        label: workflowLabelById.get(workflowId) ?? `Workflow ${workflowId.slice(0, 8)}`,
        onRemove: () => onConfigChange({
          ...taskListConfig,
          filters: {
            ...taskListConfig.filters,
            workflowIds: taskListConfig.filters.workflowIds.filter((value) => value !== workflowId),
          },
        }),
      });
    });

    taskListConfig.filters.taskTypeIds.forEach((taskTypeId) => {
      chips.push({
        key: `task-type-${taskTypeId}`,
        label: taskTypeLabelById.get(taskTypeId) ?? 'Task type',
        onRemove: () => onConfigChange({
          ...taskListConfig,
          filters: {
            ...taskListConfig.filters,
            taskTypeIds: taskListConfig.filters.taskTypeIds.filter((value) => value !== taskTypeId),
          },
        }),
      });
    });

    taskListConfig.filters.stateIds.forEach((stateId) => {
      chips.push({
        key: `state-${stateId}`,
        label: stateLabelById.get(stateId) ?? 'State',
        onRemove: () => onConfigChange({
          ...taskListConfig,
          filters: {
            ...taskListConfig.filters,
            stateIds: taskListConfig.filters.stateIds.filter((value) => value !== stateId),
          },
        }),
      });
    });

    taskListConfig.filters.tagIds.forEach((tagId) => {
      chips.push({
        key: `tag-${tagId}`,
        label: tagLabelById.get(tagId) ?? 'Tag',
        onRemove: () => onConfigChange({
          ...taskListConfig,
          filters: {
            ...taskListConfig.filters,
            tagIds: taskListConfig.filters.tagIds.filter((value) => value !== tagId),
          },
        }),
      });
    });

    if (taskListConfig.filters.completion !== DEFAULT_FILTERS.completion) {
      chips.push({
        key: `completion-${taskListConfig.filters.completion}`,
        label: COMPLETION_FILTER_LABELS[taskListConfig.filters.completion],
        onRemove: () => onConfigChange({
          ...taskListConfig,
          filters: {
            ...taskListConfig.filters,
            completion: DEFAULT_FILTERS.completion,
          },
        }),
      });
    }

    if (taskListConfig.filters.date !== DEFAULT_FILTERS.date) {
      chips.push({
        key: `date-${taskListConfig.filters.date}`,
        label: DATE_FILTER_LABELS[taskListConfig.filters.date],
        onRemove: () => onConfigChange({
          ...taskListConfig,
          filters: {
            ...taskListConfig.filters,
            date: DEFAULT_FILTERS.date,
          },
        }),
      });
    }

    return chips;
  }, [
    onConfigChange,
    setTaskFocusFilter,
    setTaskSearchQuery,
    stateLabelById,
    tagLabelById,
    taskFocusFilter,
    taskListConfig,
    taskSearchQuery,
    taskTypeLabelById,
    workflowLabelById,
  ]);

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!activeWorkspaceId) {
      return;
    }

    if (!canToggleTaskCompletion(task)) {
      return;
    }

    const displayedCompleted = isTaskCompleted(task);
    void updateTask(activeWorkspaceId, task.id, { completed: !displayedCompleted });
  };

  const handleCreateTask = async () => {
    const nextTitle = createTitle.trim();
    if (!activeWorkspaceId || !nextTitle || !resolvedCreateWorkflowId) {
      return;
    }

    try {
      const createdTask = await createTask(activeWorkspaceId, {
        title: nextTitle,
        workflow_id: resolvedCreateWorkflowId,
        task_type_id: effectiveCreateTaskTypeId || null,
      });
      setCreateTitle('');
      openTaskDetails(createdTask.id);
    } catch (error) {
      console.error('Error creating global task', error);
    }
  };

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <div className="h-full space-y-4">
      {isWorkspaceDataLoading ? (
        <div
          className="rounded-[1.5rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          Loading workspace tasks...
        </div>
      ) : null}

      <div className="space-y-3 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Quick Create
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Create a global task and resolve its workflow from the selected type when possible.
            </p>
          </div>
          {resolvedCreateWorkflowLabel ? (
            <span className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]" style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.35)' }}>
              {resolvedCreateWorkflowLabel}
            </span>
          ) : (
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
              Choose workflow
            </span>
          )}
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto]">
          <input
            type="text"
            value={createTitle}
            onChange={(event) => setCreateTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleCreateTask();
              }
            }}
            placeholder="New task title"
            className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
          />

          <select
            value={selectedCreateTaskTypeId}
            onChange={(event) => setSelectedCreateTaskTypeId(event.target.value)}
            className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
          >
            <option value="">
              {filteredCreateTaskTypeId ? 'Use filtered type' : 'No type'}
            </option>
            {workspaceTaskTypes.map((taskType) => (
              <option key={taskType.id} value={taskType.id}>
                {taskType.name}
              </option>
            ))}
          </select>

          <select
            value={selectedCreateWorkflowId}
            onChange={(event) => setSelectedCreateWorkflowId(event.target.value)}
            className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
          >
            <option value="">
              {defaultCreateWorkflowId ? 'Use type default workflow' : 'Auto-resolve workflow'}
            </option>
            {createWorkflowOptions.map((workflow) => (
              <option key={workflow.id} value={workflow.id}>
                {workflow.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleCreateTask()}
            disabled={!createTitle.trim() || !resolvedCreateWorkflowId}
            className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)' }}
          >
            <Plus size={15} />
            Create
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}>
        <input
          type="search"
          value={taskSearchQuery}
          onChange={(event) => setTaskSearchQuery(event.target.value)}
          placeholder="Search tasks in workspace"
          className="min-w-[220px] flex-1 rounded-xl border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
        />

        <select
          value={taskListConfig.filters.completion}
          onChange={(event) => onConfigChange({
            ...taskListConfig,
            filters: {
              ...taskListConfig.filters,
              completion: event.target.value as TaskListWidgetConfig['filters']['completion'],
            },
          })}
          className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="open">Open Only</option>
          <option value="completed">Completed Only</option>
        </select>

        <select
          value={taskListConfig.filters.date}
          onChange={(event) => onConfigChange({
            ...taskListConfig,
            filters: {
              ...taskListConfig.filters,
              date: event.target.value as TaskListWidgetConfig['filters']['date'],
            },
          })}
          className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
        >
          <option value="all">All Dates</option>
          <option value="overdue">Overdue</option>
          <option value="today">Today</option>
          <option value="this_week">This Week</option>
          <option value="unscheduled">Unscheduled</option>
        </select>

        <select
          value={taskListConfig.sort}
          onChange={(event) => onConfigChange({
            ...taskListConfig,
            sort: event.target.value as TaskListWidgetConfig['sort'],
          })}
          className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
        >
          <option value="due_date_asc">Due Date</option>
          <option value="updated_desc">Recently Updated</option>
        </select>

        {hasAnyActiveFilters ? (
          <button
            type="button"
            onClick={() => {
              clearTaskFocus();
              onConfigChange({
                ...taskListConfig,
                filters: DEFAULT_FILTERS,
              });
            }}
            className="rounded-xl border border-[rgba(255,255,255,0.12)] px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            Clear filters
          </button>
        ) : null}

        <span className="ml-auto text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          {filteredTasks.length} tasks
        </span>
      </div>

      {hasAnyActiveFilters ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[1.25rem] border px-3 py-2" style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)' }}>
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Active filters
          </span>
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
              style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.35)' }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {workflowOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Workflows
          </span>
          {workflowOptions.map((workflow) => {
            const active = taskListConfig.filters.workflowIds.includes(workflow.id);
            return (
              <button
                key={workflow.id}
                type="button"
                onClick={() => onConfigChange({
                  ...taskListConfig,
                  filters: {
                    ...taskListConfig.filters,
                    workflowIds: toggleArrayValue(taskListConfig.filters.workflowIds, workflow.id),
                  },
                })}
                className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                style={{
                  borderColor: active
                    ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)'
                    : 'rgba(255,255,255,0.12)',
                  background: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)' : 'transparent',
                  color: 'var(--text-primary)',
                }}
              >
                {workflow.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {taskTypeOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Task Types
          </span>
          {taskTypeOptions.map((taskType) => {
            const active = taskListConfig.filters.taskTypeIds.includes(taskType.id);
            return (
              <button
                key={taskType.id}
                type="button"
                onClick={() => onConfigChange({
                  ...taskListConfig,
                  filters: {
                    ...taskListConfig.filters,
                    taskTypeIds: toggleArrayValue(taskListConfig.filters.taskTypeIds, taskType.id),
                  },
                })}
                className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                style={{
                  borderColor: active ? `${taskType.color}cc` : `${taskType.color}55`,
                  background: active ? `${taskType.color}22` : 'transparent',
                  color: 'var(--text-primary)',
                }}
              >
                {taskType.icon.slice(0, 2)} {taskType.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {stateOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            States
          </span>
          {stateOptions.map((state) => {
            const active = taskListConfig.filters.stateIds.includes(state.id);
            return (
              <button
                key={state.id}
                type="button"
                onClick={() => onConfigChange({
                  ...taskListConfig,
                  filters: {
                    ...taskListConfig.filters,
                    stateIds: toggleArrayValue(taskListConfig.filters.stateIds, state.id),
                  },
                })}
                className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                style={{
                  borderColor: active ? `${state.color}cc` : `${state.color}55`,
                  background: active ? `${state.color}22` : 'transparent',
                  color: 'var(--text-primary)',
                }}
              >
                {state.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {tagOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Tags
          </span>
          {tagOptions.map((tag) => {
            const active = taskListConfig.filters.tagIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => onConfigChange({
                  ...taskListConfig,
                  filters: {
                    ...taskListConfig.filters,
                    tagIds: toggleArrayValue(taskListConfig.filters.tagIds, tag.id),
                  },
                })}
                className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                style={{
                  borderColor: active ? `${tag.color}cc` : `${tag.color}55`,
                  background: active ? `${tag.color}22` : 'transparent',
                  color: 'var(--text-primary)',
                }}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="rounded-[1.5rem] border border-dashed p-6 text-sm text-[var(--text-secondary)]" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
            No tasks match this view.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const stateColor = getStateColor(task);
            const stateLabel = getStateLabel(task);
            const boardName = workflowOptions.find((workflow) => workflow.id === task.workflow_id)?.label ?? 'Workflow';
            const taskType = task.task_type_id ? workspaceTaskTypes.find((item) => item.id === task.task_type_id) ?? null : null;
            const completed = isTaskCompleted(task);
            const canToggleCompleted = canToggleTaskCompletion(task);
            const dueDateMeta = getDueDateMeta(task.due_date);
            return (
              <div
                key={task.id}
                className="flex items-start gap-3 rounded-[1.5rem] border p-4 transition hover:translate-y-[-1px] hover:brightness-105"
                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
              >
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleToggleTaskComplete(task);
                  }}
                  disabled={!canToggleCompleted}
                  className="mt-1 shrink-0 rounded-full p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                  title={completed ? 'Mark task as not completed' : 'Mark task as completed'}
                  aria-label={completed ? 'Mark task as not completed' : 'Mark task as completed'}
                >
                  {completed ? <Check size={17} /> : <Circle size={17} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setTaskFocusFilter({
                              type: 'state',
                              value: task.current_state_id,
                              label: stateLabel,
                            });
                          }}
                          className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
                          style={{ borderColor: `${stateColor}66`, color: 'var(--text-primary)' }}
                        >
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stateColor }} />
                          {stateLabel}
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setTaskFocusFilter({
                              type: 'workflow',
                              value: task.workflow_id,
                              label: boardName,
                            });
                          }}
                          className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
                        >
                          {boardName}
                        </button>
                        {taskType ? (
                          <span
                            className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
                            style={{ borderColor: `${taskType.color}66`, color: 'var(--text-primary)' }}
                          >
                            <span>{taskType.icon.slice(0, 2)}</span>
                            <span>{taskType.name}</span>
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => openTaskDetails(task.id)}
                        className="mt-3 block min-w-0 text-left"
                      >
                        <h3 className={['text-base font-black text-[var(--text-primary)]', completed ? 'line-through opacity-70' : ''].join(' ')}>
                          {task.title}
                        </h3>
                        {task.description ? (
                          <p className={['mt-2 line-clamp-2 text-sm text-[var(--text-secondary)]', completed ? 'opacity-70' : ''].join(' ')}>
                            {stripHtml(task.description)}
                          </p>
                        ) : null}
                      </button>
                    </div>
                    {dueDateMeta ? (
                      <div
                        className="shrink-0 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
                        style={{
                          color: dueDateMeta.color,
                          borderColor: dueDateMeta.borderColor,
                          backgroundColor: dueDateMeta.backgroundColor,
                        }}
                      >
                        {dueDateMeta.label}
                      </div>
                    ) : null}
                  </div>

                  {task.tags.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {task.tags.map((tag) => (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setTaskFocusFilter({
                              type: 'tag',
                              value: tag.id,
                              label: tag.label,
                            });
                          }}
                          className="rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em]"
                          style={{ borderColor: `${tag.color}66`, color: 'var(--text-primary)' }}
                        >
                          {tag.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

    </div>
  );
};
