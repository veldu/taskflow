import React, { useCallback, useEffect, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { GripVertical, Trash2 } from 'lucide-react';
import type { KanbanTask as KanbanTaskData } from '../../types/widget';

interface KanbanTaskProps {
  task: KanbanTaskData;
  columnId: string;
  onUpdateTask: (taskId: string, content: string) => void;
  onDeleteTask: (taskId: string) => void;
}

export const KanbanTask: React.FC<KanbanTaskProps> = ({
  task,
  columnId,
  onUpdateTask,
  onDeleteTask,
}) => {
  const [draft, setDraft] = useState(task.content);

  useEffect(() => {
    setDraft(task.content);
  }, [task.content]);

  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `task-${task.id}`,
    data: {
      type: 'task',
      taskId: task.id,
      columnId,
    },
  });

  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `drop-task-${task.id}`,
    data: {
      type: 'task',
      taskId: task.id,
      columnId,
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
    if (nextValue && nextValue !== task.content) {
      onUpdateTask(task.id, nextValue);
      return;
    }

    if (!nextValue) {
      setDraft(task.content);
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.6 : 1,
      }}
      className={[
        'rounded-2xl border bg-white/85 p-3 shadow-sm backdrop-blur-sm transition',
        isOver ? 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.45)] shadow-md' : 'border-black/5',
      ].join(' ')}
    >
      <div className="mb-2 flex items-start gap-2">
        <button
          type="button"
          className="mt-1 rounded-md p-1 text-[var(--text-secondary)] hover:bg-black/5"
          {...listeners}
          {...attributes}
        >
          <GripVertical size={14} />
        </button>
        <textarea
          value={draft}
          rows={2}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              (event.currentTarget as HTMLTextAreaElement).blur();
            }
          }}
          className="min-h-[52px] flex-1 resize-none bg-transparent text-sm leading-5 text-[var(--text-primary)] outline-none"
        />
        <button
          type="button"
          onClick={() => onDeleteTask(task.id)}
          className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-500"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)] opacity-70">
        {new Date(task.createdAt).toLocaleDateString()}
      </p>
    </div>
  );
};
