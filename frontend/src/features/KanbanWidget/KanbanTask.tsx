import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CalendarDays, Check, Circle, GripVertical, Trash2 } from 'lucide-react';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import type { KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';

const KANBAN_TASK_CARD_CLASS =
  'group rounded-2xl border p-3 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

const KANBAN_TASK_CARD_IDLE_CLASS =
  '';

const KANBAN_TASK_CARD_ACTIVE_CLASS =
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]';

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
      label: targetDate.toLocaleDateString(),
    };
  }

  return {
    color: 'var(--text-secondary)',
    label: targetDate.toLocaleDateString(),
  };
};

interface KanbanTaskProps {
  task: KanbanTaskEntity;
  taskType: TaskTypeEntity | null;
  columnId: string;
  index: number;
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

  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `task-${task.id}`,
    data: {
      type: 'task',
      taskId: task.id,
      columnId,
      index,
    },
  });

  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `drop-task-${task.id}`,
    data: {
      type: 'task',
      taskId: task.id,
      columnId,
      index,
    },
  });

  const setNodeRef = useCallback(
    (node: HTMLDivElement | null) => {
      setDraggableNodeRef(node);
      setDroppableNodeRef(node);
    },
    [setDraggableNodeRef, setDroppableNodeRef],
  );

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

  const dueDateMeta = getDueDateMeta(task.due_date);

  return (
    <div
      ref={setNodeRef}
      onDoubleClick={() => onOpenDetails(task)}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.6 : 1,
        borderColor: isOver ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.52)' : 'var(--surface-border)',
        background: isOver ? 'var(--surface-3)' : 'var(--surface-1)',
      }}
      className={[
        KANBAN_TASK_CARD_CLASS,
        isOver ? KANBAN_TASK_CARD_ACTIVE_CLASS : KANBAN_TASK_CARD_IDLE_CLASS,
        isCompleted ? 'opacity-85' : '',
      ].join(' ')}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
          onPointerDown={(event) => event.stopPropagation()}
          {...listeners}
          {...attributes}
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
          className="shrink-0 self-start rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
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

      {(taskType || task.tags.length > 0) ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {taskType ? (
            <span
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)]"
              style={{ background: 'var(--bg-surface-hover)' }}
            >
              <TaskTypeIcon iconId={taskType.icon} size={11} />
              <span>{taskType.name}</span>
            </span>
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

      <div className="mt-3 flex items-center justify-end">
        {dueDateMeta ? (
          <div
            className="inline-flex items-center gap-1 text-[12px] font-medium"
            style={{ color: dueDateMeta.color }}
          >
            <CalendarDays size={12} />
            <span>{dueDateMeta.label}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};
