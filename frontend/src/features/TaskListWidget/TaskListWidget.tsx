import React, { useMemo, useState } from 'react';
import type { KanbanTaskEntity, KanbanTaskTag, TaskListWidgetConfig, WidgetInstance } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useKanbanStore } from '../../store/useKanbanStore';
import { TaskDetailsModal } from '../tasks/TaskDetailsModal';
import { getWorkflowColumnsForTask, getWorkflowDefinitionForTask } from '../tasks/taskWorkflowUtils';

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

export const TaskListWidget: React.FC<TaskListWidgetProps> = ({ widgetId, config, onConfigChange }) => {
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
      : allTasks.filter((task) => {
        const columns = getWorkflowColumnsForTask(task, workspace?.widgets ?? []);
        return columns[task.current_state_id]?.kind !== 'done';
      });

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
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => setSelectedTask(task)}
                className="block w-full rounded-[1.5rem] border p-4 text-left transition hover:translate-y-[-1px] hover:brightness-105"
                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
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
                    <h3 className="mt-3 text-base font-black text-[var(--text-primary)]">{task.title}</h3>
                    {task.description ? (
                      <p className="mt-2 line-clamp-2 text-sm text-[var(--text-secondary)]">
                        {stripHtml(task.description)}
                      </p>
                    ) : null}
                  </div>
                  {task.due_date ? (
                    <div className="shrink-0 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]" style={{ borderColor: 'var(--surface-border)' }}>
                      {task.due_date}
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
