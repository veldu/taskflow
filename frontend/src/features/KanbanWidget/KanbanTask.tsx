import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, CheckCircle2, Circle, GripVertical, Trash2 } from 'lucide-react';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import type { KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useWorkspaceOverlayScale } from '../workspace/useWorkspaceOverlay';
import { getCompletedDateMeta, getDueDateMeta } from '../TaskListWidget/taskListUtils';

const KANBAN_TASK_CARD_CLASS =
  'group rounded-2xl border p-3 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

const KANBAN_TASK_CARD_IDLE_CLASS =
  '';

const KANBAN_TASK_CARD_ACTIVE_CLASS =
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]';

const EMPTY_INITIATIVES: ReturnType<typeof useInitiativeStore.getState>['initiativesByWorkspace'][string] = [];

interface KanbanTaskMetaProps {
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  completedDateMeta: ReturnType<typeof getCompletedDateMeta>;
  dueDateMeta: ReturnType<typeof getDueDateMeta>;
}

const KanbanTaskMeta: React.FC<KanbanTaskMetaProps> = ({ task, taskType, completedDateMeta, dueDateMeta }) => (
  <>
    {(taskType || task.tags.length > 0 || task.initiative_id) ? (
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {taskType ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)]">
            <TaskTypeIcon iconId={taskType.icon} size={11} />
            <span>{taskType.name}</span>
          </span>
        ) : null}
        {taskType && task.initiative_id ? (
          <span className="text-[11px] text-[var(--surface-border)]">|</span>
        ) : null}
        <KanbanTaskEpicBadge task={task} />
        {(taskType || task.initiative_id) && task.tags.length > 0 ? (
          <span className="text-[11px] text-[var(--surface-border)]">|</span>
        ) : null}
        {task.tags.map((tag) => (
          <span
            key={tag.id}
            className="rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-[0.08em]"
            style={{
              backgroundColor: `${tag.color}26`,
              color: tag.color,
            }}
          >
            {tag.label}
          </span>
        ))}
      </div>
    ) : null}

    <div className="mt-3 flex items-center justify-between gap-2">
      {completedDateMeta ? (
        <div
          className="inline-flex min-w-0 items-center gap-1 text-[12px] font-medium"
          style={{ color: completedDateMeta.color }}
        >
          <CheckCircle2 size={12} className="shrink-0" />
          <span className="truncate">{completedDateMeta.label}</span>
        </div>
      ) : <span />}
      {dueDateMeta ? (
        <div
          className="inline-flex min-w-0 items-center gap-1 text-[12px] font-medium"
          style={{ color: dueDateMeta.color }}
        >
          <CalendarDays size={12} className="shrink-0" />
          <span className="truncate">{dueDateMeta.label}</span>
        </div>
      ) : null}
    </div>
  </>
);

const KanbanTaskEpicBadge: React.FC<{ task: KanbanTaskEntity }> = ({ task }) => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceInitiatives = useInitiativeStore((state) =>
    activeWorkspaceId
      ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES)
      : EMPTY_INITIATIVES,
  );
  const openEpicEditModal = useWorkspaceUIStore((state) => state.openEpicEditModal);

  const initiative = task.initiative_id
    ? (workspaceInitiatives.find((item) => item.id === task.initiative_id) ?? null)
    : null;

  if (!initiative) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        openEpicEditModal(initiative.id);
      }}
      className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
    >
      {initiative.title}
    </button>
  );
};

interface KanbanTaskPlaceholderProps {
  task: KanbanTaskEntity | null;
}

export const KanbanTaskPlaceholder: React.FC<KanbanTaskPlaceholderProps> = ({ task }) => (
  <div
    className="rounded-2xl border border-dashed px-3 py-4"
    style={{
      minHeight: task && (task.tags.length > 0 || task.due_date || task.completed_at || task.task_type_id || task.initiative_id) ? 112 : 92,
      borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.45)',
      background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08)',
      boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08)',
    }}
  >
    <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.18)]">
      <span className="px-3 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
        Drop Here
      </span>
    </div>
  </div>
);

interface KanbanTaskDragGhostProps {
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  isCompleted: boolean;
  width?: number;
}

export const KanbanTaskDragGhost: React.FC<KanbanTaskDragGhostProps> = ({
  task,
  taskType,
  isCompleted,
  width,
}) => {
  const completedDateMeta = getCompletedDateMeta(task.completed_at, isCompleted);
  const dueDateMeta = getDueDateMeta(task.due_date, isCompleted);

  return (
    <div
      className={[
        KANBAN_TASK_CARD_CLASS,
        KANBAN_TASK_CARD_ACTIVE_CLASS,
        isCompleted ? 'opacity-90' : '',
        'rotate-[1.1deg] shadow-[0_16px_40px_rgba(0,0,0,0.22)]',
      ].join(' ')}
      style={{
        width: width ?? 248,
        borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.42)',
        background: 'var(--surface-1)',
      }}
    >
      <div className="flex items-start gap-2">
        <span className="rounded-md p-1 text-[var(--text-secondary)]">
          <GripVertical size={14} />
        </span>
        <span className="shrink-0 rounded-md p-1 text-[var(--text-secondary)]">
          {isCompleted ? <Check size={15} /> : <Circle size={15} />}
        </span>
        <div className="min-w-0 flex-1">
          <span
            className={[
              'block text-[14px] font-bold leading-5 text-[var(--text-primary)]',
              isCompleted ? 'line-through opacity-70' : '',
            ].join(' ')}
            style={{
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {task.title}
          </span>
        </div>
      </div>

      <KanbanTaskMeta
        task={task}
        taskType={taskType}
        completedDateMeta={completedDateMeta}
        dueDateMeta={dueDateMeta}
      />
    </div>
  );
};

interface KanbanTaskProps {
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  columnId: string;
  index: number;
  onMovePointerDown?: (payload: {
    pointerId: number;
    taskId: string;
    columnId: string;
    index: number;
    clientX: number;
    clientY: number;
    pointerOffsetX: number;
    pointerOffsetY: number;
    cardWidth: number;
    cardHeight: number;
  }) => void;
  onUpdateTask: (taskId: string, title: string) => void;
  onToggleComplete: (task: KanbanTaskEntity) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenDetails: (task: KanbanTaskEntity) => void;
  isCompleted: boolean;
  canToggleComplete: boolean;
}

export const KanbanTask: React.FC<KanbanTaskProps> = ({
  task,
  taskType,
  columnId,
  index,
  onMovePointerDown,
  onUpdateTask,
  onToggleComplete,
  onDeleteTask,
  onOpenDetails,
  isCompleted,
  canToggleComplete,
}) => {
  const [draft, setDraft] = useState(task.title);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const titleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const workspaceScale = useWorkspaceOverlayScale();

  const commitDraft = () => {
    const nextValue = draft.trim();
    if (nextValue && nextValue !== task.title) {
      onUpdateTask(task.id, nextValue);
    } else if (!nextValue) {
      setDraft(task.title);
    }

    setIsEditingTitle(false);
  };

  useEffect(() => {
    if (!isEditingTitle) {
      return;
    }

    titleTextareaRef.current?.focus();
    titleTextareaRef.current?.setSelectionRange(draft.length, draft.length);
  }, [draft.length, isEditingTitle]);

  const dueDateMeta = getDueDateMeta(task.due_date, isCompleted);
  const completedDateMeta = getCompletedDateMeta(task.completed_at, isCompleted);

  return (
    <div
      data-kanban-task-card="true"
      data-kanban-task-id={task.id}
      data-kanban-task-index={index}
      onDoubleClick={() => onOpenDetails(task)}
      style={{
        borderColor: 'var(--surface-border)',
        background: 'var(--surface-1)',
      }}
      className={[
        KANBAN_TASK_CARD_CLASS,
        KANBAN_TASK_CARD_IDLE_CLASS,
        isCompleted ? 'opacity-85' : '',
      ].join(' ')}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
          onPointerDownCapture={(event) => {
            const card = event.currentTarget.closest('[data-kanban-task-card="true"]');
            if (!(card instanceof HTMLElement)) {
              return;
            }

            const rect = card.getBoundingClientRect();
            const safeWorkspaceScale = workspaceScale > 0 ? workspaceScale : 1;

            onMovePointerDown?.({
              pointerId: event.pointerId,
              taskId: task.id,
              columnId,
              index,
              clientX: event.clientX,
              clientY: event.clientY,
              pointerOffsetX: (event.clientX - rect.left) / safeWorkspaceScale,
              pointerOffsetY: (event.clientY - rect.top) / safeWorkspaceScale,
              cardWidth: card.offsetWidth,
              cardHeight: card.offsetHeight,
            });
            event.preventDefault();
            event.stopPropagation();
          }}
          aria-label="Move task"
        >
          <GripVertical size={14} />
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleComplete(task);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          disabled={!canToggleComplete}
          className="shrink-0 self-start rounded-full p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          title={isCompleted ? 'Mark task as not completed' : 'Mark task as completed'}
          aria-label={isCompleted ? 'Mark task as not completed' : 'Mark task as completed'}
        >
          {isCompleted ? <Check size={15} /> : <Circle size={15} />}
        </button>
        {isEditingTitle ? (
          <textarea
            ref={titleTextareaRef}
            value={draft}
            rows={2}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              }

              if (event.key === 'Escape') {
                event.preventDefault();
                setDraft(task.title);
                setIsEditingTitle(false);
              }
            }}
            className={[
              'min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[14px] font-bold leading-5 text-[var(--text-primary)] outline-none',
              isCompleted ? 'line-through opacity-70' : '',
            ].join(' ')}
          />
        ) : (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setDraft(task.title);
              setIsEditingTitle(true);
            }}
            className={[
              'min-w-0 flex-1 bg-transparent text-left text-[14px] font-bold leading-5 text-[var(--text-primary)]',
              isCompleted ? 'line-through opacity-70' : '',
            ].join(' ')}
          >
            <span
              className="block overflow-hidden text-ellipsis"
              style={{
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
              }}
            >
              {task.title}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onDeleteTask(task.id)}
          className="ml-auto shrink-0 self-center rounded-md p-1 text-[var(--text-secondary)] opacity-0 transition-opacity hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] group-hover:opacity-100"
          aria-label="Delete task"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <KanbanTaskMeta
        task={task}
        taskType={taskType}
        completedDateMeta={completedDateMeta}
        dueDateMeta={dueDateMeta}
      />
    </div>
  );
};
