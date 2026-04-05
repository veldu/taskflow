import React from 'react';
import { CalendarClock, Check, Circle } from 'lucide-react';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import type { KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkspaceTaskFocusFilter } from '../../store/useWorkspaceUIStore';
import type { TaskWorkflowDefinition } from '../workflows/workflowDefinition';
import { canToggleTaskCompletionWithSources, isTaskCompletedWithSources } from '../tasks/taskWorkflowUtils';
import { getDueDateMeta, getStateColor, getStateLabel } from './taskListUtils';

interface TaskListRowProps {
  onOpenTaskDetails: (taskId: string) => void;
  onOpenEpic: (initiativeId: string) => void;
  onSetTaskFocusFilter: (filter: WorkspaceTaskFocusFilter) => void;
  onToggleTaskComplete: (task: KanbanTaskEntity) => void;
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  initiativeColor?: string | null;
  initiativeLabel?: string | null;
  workflowDefinitionsById: ReadonlyMap<string, TaskWorkflowDefinition>;
  workflowLabel: string;
}

export const TaskListRow: React.FC<TaskListRowProps> = ({
  onOpenTaskDetails,
  onOpenEpic,
  onSetTaskFocusFilter,
  onToggleTaskComplete,
  task,
  taskType,
  initiativeColor,
  initiativeLabel,
  workflowDefinitionsById,
  workflowLabel,
}) => {
  const workflowSources = { workflowDefinitionsById };
  const stateLabel = getStateLabel(task, workflowSources);
  const stateColor = getStateColor(task, workflowSources);
  const dueDateMeta = getDueDateMeta(task.due_date);
  const completed = isTaskCompletedWithSources(task, workflowSources);
  const canToggleCompleted = canToggleTaskCompletionWithSources(task, workflowSources);

  return (
    <div
      className="rounded-[1.45rem] border px-4 py-3.5 transition hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] hover:bg-[rgba(255,255,255,0.05)]"
      style={{
        borderColor: 'var(--surface-border)',
        background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.02))',
      }}
    >
      <div className="flex items-start gap-3.5">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleTaskComplete(task);
          }}
          disabled={!canToggleCompleted}
          className="mt-0.5 shrink-0 rounded-full border p-1.5 text-[var(--text-secondary)] transition hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          style={{
            borderColor: completed ? 'rgba(34,197,94,0.28)' : 'rgba(255,255,255,0.1)',
            background: completed ? 'rgba(34,197,94,0.12)' : 'rgba(255,255,255,0.03)',
          }}
          title={completed ? 'Mark task as not completed' : 'Mark task as completed'}
          aria-label={completed ? 'Mark task as not completed' : 'Mark task as completed'}
        >
          {completed ? <Check size={17} /> : <Circle size={17} />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenTaskDetails(task.id)}
                className="block min-w-0 flex-1 text-left"
              >
                <h3
                  className={[
                    'text-[15px] font-semibold leading-6 text-[var(--text-primary)] sm:text-[16px]',
                    completed ? 'line-through opacity-65' : '',
                  ].join(' ')}
                >
                  {task.title}
                </h3>
              </button>

              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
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
                  className="rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-[0.04em] transition hover:brightness-110"
                  style={{
                    color: stateColor,
                    borderColor: `${stateColor}4d`,
                    background: `${stateColor}14`,
                  }}
                >
                  {stateLabel}
                </button>

                {taskType ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
                    style={{
                      color: taskType.color,
                      borderColor: `${taskType.color}4d`,
                      background: `${taskType.color}14`,
                    }}
                  >
                    <TaskTypeIcon iconId={taskType.icon} size={11} />
                    {taskType.name}
                  </span>
                ) : null}
              </div>

              <div className="mt-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--text-secondary)]">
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
                  className="truncate rounded-md px-1 py-0.5 font-medium transition hover:text-[var(--text-primary)]"
                >
                  {workflowLabel}
                </button>

                {dueDateMeta ? (
                  <>
                    <span className="text-[var(--surface-border)]">|</span>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium"
                      style={{
                        color: dueDateMeta.color,
                        borderColor: dueDateMeta.borderColor,
                        backgroundColor: dueDateMeta.backgroundColor,
                      }}
                    >
                      <CalendarClock size={12} />
                      {dueDateMeta.label}
                    </span>
                  </>
                ) : null}

                {task.tags.length > 0 ? (
                  <>
                    <span className="text-[var(--surface-border)]">|</span>
                    {task.tags.map((tag) => (
                      <span
                        key={tag.id}
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-[0.08em]"
                        style={{
                          color: tag.color,
                          background: `${tag.color}18`,
                        }}
                      >
                        {tag.label}
                      </span>
                    ))}
                  </>
                ) : null}
              </div>

              {initiativeLabel ? (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSetTaskFocusFilter({
                        type: 'initiative',
                        value: task.initiative_id as string,
                        label: initiativeLabel,
                      });
                    }}
                    className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition hover:brightness-110"
                    style={{
                      borderColor: `${initiativeColor ?? '#38bdf8'}4d`,
                      background: `${initiativeColor ?? '#38bdf8'}14`,
                    }}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: initiativeColor ?? '#38bdf8' }} />
                    <span>{initiativeLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (task.initiative_id) {
                        onOpenEpic(task.initiative_id);
                      }
                    }}
                    className="ml-2 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                  >
                    Open epic
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
