import React from 'react';
import { CalendarDays, Check, CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import type { KanbanTaskEntity, TaskListDisplayConfig } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { InitiativeEntity } from '../../types/temporal';
import type { WorkspaceTaskFocusFilter } from '../../store/useWorkspaceUIStore';
import type { TaskWorkflowDefinition } from '../workflows/workflowDefinition';
import { canToggleTaskCompletionWithSources, isTaskCompletedWithSources } from '../tasks/taskWorkflowUtils';
import { getCompletedDateMeta, getDueDateMeta, getStateColor, getStateLabel } from './taskListUtils';

interface TaskListRowProps {
  display: TaskListDisplayConfig;
  initiative: InitiativeEntity | null;
  onDeleteTask: (task: KanbanTaskEntity) => void;
  onOpenTaskDetails: (taskId: string) => void;
  onSetTaskFocusFilter: (filter: WorkspaceTaskFocusFilter) => void;
  onToggleTaskComplete: (task: KanbanTaskEntity) => void;
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  workflowDefinitionsById: ReadonlyMap<string, TaskWorkflowDefinition>;
  workflowLabel: string;
}

export const TaskListRow: React.FC<TaskListRowProps> = ({
  display,
  initiative,
  onDeleteTask,
  onOpenTaskDetails,
  onSetTaskFocusFilter,
  onToggleTaskComplete,
  task,
  taskType,
  workflowDefinitionsById,
  workflowLabel,
}) => {
  const workflowSources = { workflowDefinitionsById };
  const stateLabel = getStateLabel(task, workflowSources);
  const stateColor = getStateColor(task, workflowSources);
  const completed = isTaskCompletedWithSources(task, workflowSources);
  const canToggleCompleted = canToggleTaskCompletionWithSources(task, workflowSources);
  const dueDateMeta = getDueDateMeta(task.due_date, completed);
  const completedDateMeta = getCompletedDateMeta(task.completed_at, completed);

  const showDueDate = display.showDueDate && !!dueDateMeta;
  const showCompletedDate = !!completedDateMeta;
  const showTaskType = display.showTaskType && !!taskType;
  const showEpic = display.showEpic && !!initiative;
  const showTags = display.showTags && task.tags.length > 0;
  const hasBottomRow = showDueDate || showCompletedDate || showTaskType || showEpic || showTags;

  return (
    <div
      className="group rounded-[1.45rem] border px-4 py-3.5 transition hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] hover:bg-[rgba(255,255,255,0.05)]"
      style={{
        borderColor: 'var(--surface-border)',
        background: 'var(--surface-1)',
      }}
    >
      <div className="flex items-start gap-3.5">
        {display.showCompleteButton ? (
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
            {completed ? <Check size={15} /> : <Circle size={15} />}
          </button>
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="min-w-0">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenTaskDetails(task.id)}
                  className="block min-w-0 flex-1 text-left"
                >
                  <h3
                    className={[
                      'm-0 text-[15px] font-semibold leading-6 text-[var(--text-primary)] sm:text-[16px]',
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
                      onDeleteTask(task);
                    }}
                    className="opacity-0 group-hover:opacity-100 rounded-lg p-1 text-[var(--text-secondary)] transition-opacity hover:bg-red-500/10 hover:text-red-500"
                    title="Delete task"
                    aria-label="Delete task"
                  >
                    <Trash2 size={13} />
                  </button>

                  {(display.showWorkflow || display.showState) ? (<>
                    {display.showWorkflow ? (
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
                        className="truncate text-[12px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                      >
                        {workflowLabel}
                      </button>
                    ) : null}

                    {display.showState ? (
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
                    ) : null}
                  </>) : null}
                </div>
              </div>

              {hasBottomRow ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--text-secondary)]">
                  {showDueDate ? (
                    <span
                      className="inline-flex items-center gap-1 text-[12px] font-medium"
                      style={{ color: dueDateMeta!.color }}
                    >
                      <CalendarDays size={12} />
                      {dueDateMeta!.label}
                    </span>
                  ) : null}

                  {showCompletedDate ? (
                    <>
                      {showDueDate ? <span className="text-[var(--surface-border)]">|</span> : null}
                      <span
                        className="inline-flex items-center gap-1 text-[12px] font-medium"
                        style={{ color: completedDateMeta!.color }}
                      >
                        <CheckCircle2 size={12} />
                        {completedDateMeta!.label}
                      </span>
                    </>
                  ) : null}

                  {showTaskType ? (
                    <>
                      {(showDueDate || showCompletedDate) ? <span className="text-[var(--surface-border)]">|</span> : null}
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.06em]">
                        <TaskTypeIcon iconId={taskType!.icon} size={11} />
                        {taskType!.name}
                      </span>
                    </>
                  ) : null}

                  {showEpic ? (
                    <>
                      {(showDueDate || showCompletedDate || showTaskType) ? <span className="text-[var(--surface-border)]">|</span> : null}
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.06em]">
                        {initiative!.title}
                      </span>
                    </>
                  ) : null}

                  {showTags ? (
                    <>
                      {(showDueDate || showCompletedDate || showTaskType || showEpic) ? <span className="text-[var(--surface-border)]">|</span> : null}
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
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
