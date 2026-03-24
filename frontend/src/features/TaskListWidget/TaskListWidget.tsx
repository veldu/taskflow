import React, { useMemo, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import type { KanbanTaskEntity, KanbanTaskTag, TaskListWidgetConfig, WidgetInstance } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useKanbanStore } from '../../store/useKanbanStore';
import { TaskDetailsModal } from '../tasks/TaskDetailsModal';
import { canToggleTaskCompletion, getWorkflowColumnsForTask, getWorkflowDefinitionForTask, isTaskCompleted } from '../tasks/taskWorkflowUtils';

interface TaskListWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
}

const DEFAULT_CONFIG: TaskListWidgetConfig = {
  version: 1,
  boardId: null,
  showCompleted: true,
};

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_TAGS: KanbanTaskTag[] = [];
const EMPTY_COLUMNS: Record<string, never> = {};
const EMPTY_COLUMN_ORDER: string[] = [];

const normalizeTaskListConfig = (rawConfig: unknown): TaskListWidgetConfig => {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return DEFAULT_CONFIG;
  }

  const config = rawConfig as Record<string, unknown>;
  return {
    version: 1,
    boardId: typeof config.boardId === 'string' && config.boardId ? config.boardId : null,
    showCompleted: typeof config.showCompleted === 'boolean' ? config.showCompleted : true,
  };
};

const stripHtml = (value: string): string =>
  value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const getStateLabel = (task: KanbanTaskEntity, widgets: WidgetInstance[]): string => {
  const columns = getWorkflowColumnsForTask(task, widgets);
  return columns[task.current_state_id]?.title ?? 'State';
};

const getStateColor = (task: KanbanTaskEntity, widgets: WidgetInstance[]): string => {
  const columns = getWorkflowColumnsForTask(task, widgets);
  return columns[task.current_state_id]?.color ?? '#94a3b8';
};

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
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const updateTask = useTaskStore((state) => state.updateTask);
  const loadKanbanTasks = useKanbanStore((state) => state.loadKanbanTasks);
  const [selectedTask, setSelectedTask] = useState<KanbanTaskEntity | null>(null);
  const workspaceTasks = activeWorkspaceId ? (tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS;

  const kanbanBoards = useMemo(
    () => (workspace?.widgets ?? []).filter((item) => item.type === 'kanban'),
    [workspace],
  );

  const filteredTasks = useMemo(() => {
    const allTasks = taskListConfig.boardId
      ? workspaceTasks.filter((task) => task.board_widget_id === taskListConfig.boardId)
      : workspaceTasks;

    const visibleTasks = taskListConfig.showCompleted
      ? allTasks
      : allTasks.filter((task) => !isTaskCompleted(task, workspace?.widgets ?? []));

    return [...visibleTasks].sort((left, right) => {
      if (left.due_date && right.due_date && left.due_date !== right.due_date) {
        return left.due_date.localeCompare(right.due_date);
      }
      if (left.due_date && !right.due_date) {
        return -1;
      }
      if (!left.due_date && right.due_date) {
        return 1;
      }
      return right.updated_at.localeCompare(left.updated_at);
    });
  }, [taskListConfig.boardId, taskListConfig.showCompleted, workspace?.widgets, workspaceTasks]);

  const handleSaveTask = (taskId: string, patch: { title: string; description: string; due_date: string | null; tags: KanbanTaskTag[]; current_state_id: string }) => {
    if (!activeWorkspaceId || !selectedTask) {
      return;
    }
    void updateTask(activeWorkspaceId, taskId, patch).then(async () => {
      await loadKanbanTasks(selectedTask.board_widget_id, true);
    });
  };

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!activeWorkspaceId) {
      return;
    }

    if (!canToggleTaskCompletion(task, workspace?.widgets ?? [])) {
      return;
    }

    void updateTask(activeWorkspaceId, task.id, { completed: !task.completed }).then(async () => {
      await loadKanbanTasks(task.board_widget_id, true);
    });
  };

  const selectedTaskColumns = useMemo(
    () => (selectedTask ? getWorkflowColumnsForTask(selectedTask, workspace?.widgets ?? []) : EMPTY_COLUMNS),
    [selectedTask, workspace?.widgets],
  );
  const selectedTaskColumnOrder = useMemo(
    () => (selectedTask ? getWorkflowDefinitionForTask(selectedTask, workspace?.widgets ?? []).columnOrder : EMPTY_COLUMN_ORDER),
    [selectedTask, workspace?.widgets],
  );
  const availableTags = useMemo(
    () => filteredTasks.flatMap((task) => task.tags),
    [filteredTasks],
  );

  if (!workspace || !activeWorkspaceId) {
    return null;
  }

  return (
    <div className="h-full space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-[1.5rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}>
        <select
          value={taskListConfig.boardId ?? ''}
          onChange={(event) => onConfigChange({ ...taskListConfig, boardId: event.target.value || null })}
          className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none"
        >
          <option value="">All Boards</option>
          {kanbanBoards.map((board) => (
            <option key={board.id} value={board.id}>
              {board.name}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={taskListConfig.showCompleted}
            onChange={(event) => onConfigChange({ ...taskListConfig, showCompleted: event.target.checked })}
          />
          Show completed
        </label>

        <span className="ml-auto text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          {filteredTasks.length} tasks
        </span>
      </div>

      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="rounded-[1.5rem] border border-dashed p-6 text-sm text-[var(--text-secondary)]" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
            No tasks match this view.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const stateColor = getStateColor(task, workspace.widgets);
            const stateLabel = getStateLabel(task, workspace.widgets);
            const boardName = kanbanBoards.find((board) => board.id === task.board_widget_id)?.name ?? 'Board';
            const completed = isTaskCompleted(task, workspace.widgets);
            const canToggleCompleted = canToggleTaskCompletion(task, workspace.widgets);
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
                <button
                  type="button"
                  onClick={() => setSelectedTask(task)}
                  className="block min-w-0 flex-1 text-left"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]" style={{ borderColor: `${stateColor}66`, color: 'var(--text-primary)' }}>
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stateColor }} />
                          {stateLabel}
                        </span>
                        <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                          {boardName}
                        </span>
                      </div>
                      <h3 className={['mt-3 text-base font-black text-[var(--text-primary)]', completed ? 'line-through opacity-70' : ''].join(' ')}>
                        {task.title}
                      </h3>
                      {task.description ? (
                        <p className={['mt-2 line-clamp-2 text-sm text-[var(--text-secondary)]', completed ? 'opacity-70' : ''].join(' ')}>
                          {stripHtml(task.description)}
                        </p>
                      ) : null}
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
                        <span
                          key={tag.id}
                          className="rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em]"
                          style={{ borderColor: `${tag.color}66`, color: 'var(--text-primary)' }}
                        >
                          {tag.label}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </button>
              </div>
            );
          })
        )}
      </div>

      <TaskDetailsModal
        isOpen={selectedTask !== null}
        task={selectedTask}
        columns={selectedTaskColumns}
        columnOrder={selectedTaskColumnOrder}
        availableTags={availableTags.length > 0 ? availableTags : EMPTY_TAGS}
        onClose={() => setSelectedTask(null)}
        onSave={handleSaveTask}
      />
    </div>
  );
};
