import React, { useCallback, useEffect, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CalendarDays, GripVertical, Trash2 } from 'lucide-react';
import type { KanbanTaskEntity } from '../../types/widget';
import { getTagTextColor } from './kanbanUtils';
import { htmlToPlainText, isRichTextHtmlEmpty } from '../../lib/richText';

const KANBAN_TASK_CARD_CLASS =
  'rounded-2xl border bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.66)] p-3 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

const KANBAN_TASK_CARD_IDLE_CLASS =
  'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)]';

const KANBAN_TASK_CARD_ACTIVE_CLASS =
  'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.46)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.76)] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]';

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
      color: 'rgb(var(--theme-r), var(--theme-g), var(--theme-b))',
      borderColor: 'rgba(var(--theme-r), var(--theme-g), var(--theme-b), 0.85)',
      backgroundColor: 'rgba(var(--theme-r), var(--theme-g), var(--theme-b), 0.22)',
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
  columnId: string;
  index: number;
  onUpdateTask: (taskId: string, title: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenDetails: (task: KanbanTaskEntity) => void;
}

export const KanbanTask: React.FC<KanbanTaskProps> = ({
  task,
  columnId,
  index,
  onUpdateTask,
  onDeleteTask,
  onOpenDetails,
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
      }}
      className={[
        KANBAN_TASK_CARD_CLASS,
        isOver ? KANBAN_TASK_CARD_ACTIVE_CLASS : KANBAN_TASK_CARD_IDLE_CLASS,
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
          className="flex-1 bg-transparent text-sm font-medium leading-5 text-[var(--text-primary)] outline-none"
        />
        <button
          type="button"
          onClick={() => onDeleteTask(task.id)}
          className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500"
        >
          <Trash2 size={14} />
        </button>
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
      {!isRichTextHtmlEmpty(task.description) ? (
        <p className="mb-2 line-clamp-2 text-xs leading-5 text-[var(--text-secondary)]">{descriptionPreview}</p>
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
