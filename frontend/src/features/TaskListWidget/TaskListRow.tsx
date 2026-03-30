import React from 'react';
import { Check, Circle } from 'lucide-react';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import type { KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkspaceTaskFocusFilter } from '../../store/useWorkspaceUIStore';
import type { TaskWorkflowDefinition } from '../workflows/workflowDefinition';
import { canToggleTaskCompletionWithSources, isTaskCompletedWithSources } from '../tasks/taskWorkflowUtils';
import { getDueDateMeta, getStateColor, getStateLabel, stripHtml } from './taskListUtils';

interface TaskListRowProps {
  onOpenTaskDetails: (taskId: string) => void;
  onSetTaskFocusFilter: (filter: WorkspaceTaskFocusFilter) => void;
  onToggleTaskComplete: (task: KanbanTaskEntity) => void;
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  initiativeLabel?: string | null;
  workflowDefinitionsById: ReadonlyMap<string, TaskWorkflowDefinition>;
  workflowLabel: string;
}

export const TaskListRow: React.FC<TaskListRowProps> = ({
  onOpenTaskDetails,
  onSetTaskFocusFilter,
  onToggleTaskComplete,
  task,
  taskType,
  initiativeLabel,
  workflowDefinitionsById,
  workflowLabel,
}) => {
  const workflowSources = { workflowDefinitionsById };
  const stateColor = getStateColor(task, workflowSources);
  const stateLabel = getStateLabel(task, workflowSources);
  const dueDateMeta = getDueDateMeta(task.due_date);
  const completed = isTaskCompletedWithSources(task, workflowSources);
  const canToggleCompleted = canToggleTaskCompletionWithSources(task, workflowSources);

  return (
    <div
      className="rounded-[1.35rem] border p-3 transition hover:translate-y-[-1px] hover:brightness-105"
      style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleTaskComplete(task);
          }}
          disabled={!canToggleCompleted}
          className="mt-0.5 shrink-0 rounded-full p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          title={completed ? 'Mark task as not completed' : 'Mark task as completed'}
          aria-label={completed ? 'Mark task as not completed' : 'Mark task as completed'}
        >
          {completed ? <Check size={17} /> : <Circle size={17} />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSetTaskFocusFilter({
                      type: 'state',
                      value: task.current_state_id,
                      label: stateLabel,
                    });
                  }}
                  className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em]"
                  style={{ borderColor: `${stateColor}66`, color: 'var(--text-primary)' }}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stateColor }} />
                  {stateLabel}
                </button>

                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSetTaskFocusFilter({
                      type: 'workflow',
                      value: task.workflow_id,
                      label: workflowLabel,
                    });
                  }}
                  className="rounded-full border border-[rgba(255,255,255,0.1)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
                >
                  {workflowLabel}
                </button>

                {taskType ? (
                  <span
                    className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em]"
                    style={{ borderColor: `${taskType.color}66`, color: 'var(--text-primary)' }}
                  >
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full"
                      style={{ background: `${taskType.color}22`, color: taskType.color }}
                    >
                      <TaskTypeIcon iconId={taskType.icon} size={11} strokeWidth={2.4} />
                    </span>
                    <span>{taskType.name}</span>
                  </span>
                ) : null}

                {initiativeLabel ? (
                  <span className="rounded-full border border-[rgba(255,255,255,0.1)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                    {initiativeLabel}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => onOpenTaskDetails(task.id)}
                className="block min-w-0 text-left"
              >
                <h3 className={['text-[15px] font-black text-[var(--text-primary)]', completed ? 'line-through opacity-70' : ''].join(' ')}>
                  {task.title}
                </h3>
                {task.description ? (
                  <p className={['mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]', completed ? 'opacity-70' : ''].join(' ')}>
                    {stripHtml(task.description)}
                  </p>
                ) : null}
              </button>
            </div>

            {dueDateMeta ? (
              <div
                className="shrink-0 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em]"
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
                    onSetTaskFocusFilter({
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
    </div>
  );
};
