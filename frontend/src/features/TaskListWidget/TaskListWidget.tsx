import React, { useMemo } from 'react';
import { Check, Circle } from 'lucide-react';
import type { KanbanTaskEntity, TaskListWidgetConfig } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useKanbanStore } from '../../store/useKanbanStore';
import { canToggleTaskCompletion, getWorkflowColumnsForTask, isTaskCompleted } from '../tasks/taskWorkflowUtils';
import { applyTaskFilters, createDefaultTaskFilters, searchTasks, sortTasks } from '../tasks/taskFilterUtils';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';

interface TaskListWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
}

const DEFAULT_CONFIG: TaskListWidgetConfig = {
  version: 2,
  filters: createDefaultTaskFilters(),
  sort: 'due_date_asc',
};

const EMPTY_TASKS: KanbanTaskEntity[] = [];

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
    version: 2,
    filters: {
      workflowIds: Array.isArray(rawFilters?.workflowIds)
        ? rawFilters.workflowIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : (legacyBoardId ? [legacyBoardId] : []),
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
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const workspace = workspaces.find((item) => item.id === activeWorkspaceId) ?? null;
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const taskSearchQuery = useWorkspaceUIStore((state) => state.taskSearchQuery);
  const taskFocusFilter = useWorkspaceUIStore((state) => state.taskFocusFilter);
  const setTaskSearchQuery = useWorkspaceUIStore((state) => state.setTaskSearchQuery);
  const setTaskFocusFilter = useWorkspaceUIStore((state) => state.setTaskFocusFilter);
  const clearTaskFocus = useWorkspaceUIStore((state) => state.clearTaskFocus);
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const updateTask = useTaskStore((state) => state.updateTask);
  const loadKanbanTasks = useKanbanStore((state) => state.loadKanbanTasks);
  const workspaceTasks = activeWorkspaceId ? (tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS;

  const kanbanBoards = useMemo(
    () => (workspace?.widgets ?? []).filter((item) => item.type === 'kanban'),
    [workspace],
  );

  const workflowOptions = useMemo<WorkflowOption[]>(() => {
    const boardNameByWorkflowId = new Map<string, string>();
    kanbanBoards.forEach((board) => {
      boardNameByWorkflowId.set(getBoardWorkflowId(board), board.name);
    });

    return Array.from(new Set(workspaceTasks.map((task) => task.workflow_id)))
      .map((workflowId) => ({
        id: workflowId,
        label: boardNameByWorkflowId.get(workflowId) ?? `Workflow ${workflowId.slice(0, 8)}`,
      }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [kanbanBoards, workspaceTasks]);

  const tasksForFacetOptions = useMemo(() => {
    if (taskListConfig.filters.workflowIds.length === 0) {
      return workspaceTasks;
    }

    return workspaceTasks.filter((task) => taskListConfig.filters.workflowIds.includes(task.workflow_id));
  }, [taskListConfig.filters.workflowIds, workspaceTasks]);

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

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!activeWorkspaceId) {
      return;
    }

    if (!canToggleTaskCompletion(task)) {
      return;
    }

    void updateTask(activeWorkspaceId, task.id, { completed: !task.completed }).then(async () => {
      await loadKanbanTasks(task.board_widget_id, true);
    });
  };

  if (!workspace || !activeWorkspaceId) {
    return null;
  }

  return (
    <div className="h-full space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}>
        <input
          type="search"
          value={taskSearchQuery}
          onChange={(event) => setTaskSearchQuery(event.target.value)}
          placeholder="Search tasks in workspace"
          className="min-w-[220px] flex-1 rounded-xl border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
        />

        <select
          value={taskListConfig.filters.workflowIds[0] ?? ''}
          onChange={(event) => onConfigChange({
            ...taskListConfig,
            filters: {
              ...taskListConfig.filters,
              workflowIds: event.target.value ? [event.target.value] : [],
            },
          })}
          className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
        >
          <option value="">All Workflows</option>
          {workflowOptions.map((workflow) => (
            <option key={workflow.id} value={workflow.id}>
              {workflow.label}
            </option>
          ))}
        </select>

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

        {(taskSearchQuery || taskFocusFilter || taskListConfig.filters.stateIds.length > 0 || taskListConfig.filters.tagIds.length > 0) ? (
          <button
            type="button"
            onClick={() => {
              clearTaskFocus();
              onConfigChange({
                ...taskListConfig,
                filters: {
                  ...taskListConfig.filters,
                  stateIds: [],
                  tagIds: [],
                },
              });
            }}
            className="rounded-xl border border-[rgba(255,255,255,0.12)] px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            Clear focus
          </button>
        ) : null}

        <span className="ml-auto text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          {filteredTasks.length} tasks
        </span>
      </div>

      {taskFocusFilter ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[1.25rem] border px-3 py-2" style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)' }}>
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Workspace focus
          </span>
          <button
            type="button"
            onClick={() => setTaskFocusFilter(null)}
            className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.35)' }}
          >
            {taskFocusFilter.label}
          </button>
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
