import React, { useCallback, useEffect, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CalendarDays, Check, Circle, GripVertical, Trash2 } from 'lucide-react';
import type { KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import { getTagTextColor } from './kanbanUtils';
import { htmlToPlainText, isRichTextHtmlEmpty } from '../../lib/richText';

const KANBAN_TASK_CARD_CLASS =
  'rounded-2xl border p-3 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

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

  useEffect(() => {
    setDraft(task.title);
  }, [task.title]);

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
      return;
    }

    if (!nextValue) {
      setDraft(task.title);
    }
  };

  const descriptionPreview = htmlToPlainText(task.description);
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
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
          onPointerDown={(event) => event.stopPropagation()}
          {...listeners}
          {...attributes}
        >
          <GripVertical size={14} />
        </button>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              (event.currentTarget as HTMLInputElement).blur();
            }
          }}
          className={[
            'min-w-0 flex-1 bg-transparent text-sm font-medium leading-5 text-[var(--text-primary)] outline-none',
            isCompleted ? 'line-through opacity-70' : '',
          ].join(' ')}
        />
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleComplete(task);
            }}
            onPointerDown={(event) => event.stopPropagation()}
            disabled={!canToggleComplete}
            className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            title={isCompleted ? 'Mark task as not completed' : 'Mark task as completed'}
            aria-label={isCompleted ? 'Mark task as not completed' : 'Mark task as completed'}
          >
            {isCompleted ? <Check size={15} /> : <Circle size={15} />}
          </button>
          <button
            type="button"
            onClick={() => onDeleteTask(task.id)}
            className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {task.tags.length > 0 ? (
        <div className="mb-3 flex flex-wrap gap-2">
          {task.tags.map((tag) => (
            <span
              key={tag.id}
              className="rounded-full border px-2.5 py-1 text-[11px] font-black"
              style={{
                backgroundColor: tag.color,
                color: getTagTextColor(tag.color),
                borderColor: 'rgba(255,255,255,0.22)',
              }}
            >
              {tag.label}
            </span>
          ))}
        </div>
      ) : null}
      {taskType ? (
        <div className="mb-3 flex flex-wrap gap-2">
          <span
            className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.08em]"
            style={{
              borderColor: `${taskType.color}66`,
              backgroundColor: `${taskType.color}22`,
              color: 'var(--text-primary)',
            }}
          >
            <span>{taskType.icon.slice(0, 2)}</span>
            <span>{taskType.name}</span>
          </span>
        </div>
      ) : null}
      {!isRichTextHtmlEmpty(task.description) ? (
        <p className={['mb-2 line-clamp-2 text-xs leading-5 text-[var(--text-secondary)]', isCompleted ? 'opacity-70' : ''].join(' ')}>
          {descriptionPreview}
        </p>
      ) : null}
      <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)]">
        <p>{new Date(task.created_at).toLocaleDateString()}</p>
        {dueDateMeta ? (
          <div
            className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-black tracking-[0.08em]"
            style={{
              color: dueDateMeta.color,
              borderColor: dueDateMeta.borderColor,
              backgroundColor: dueDateMeta.backgroundColor,
            }}
          >
            <CalendarDays size={11} />
            <span>{dueDateMeta.label}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};
