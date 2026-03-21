import React, { useEffect, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import type { KanbanColumn as KanbanColumnData, KanbanTaskEntity } from '../../types/widget';
import { KanbanTask } from './KanbanTask';

const KANBAN_NEW_TASK_BUTTON_CLASS =
  'mt-3 flex items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

const KANBAN_NEW_TASK_BUTTON_IDLE_CLASS =
  'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.44)]';

const KANBAN_NEW_TASK_BUTTON_HOVER_CLASS =
  'hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.56)]';

interface KanbanColumnProps {
  column: KanbanColumnData;
  columnIndex: number;
  tasks: KanbanTaskEntity[];
  onRenameColumn: (columnId: string, title: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
  onUpdateTask: (taskId: string, title: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenTaskDetails: (task: KanbanTaskEntity) => void;
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  column,
  columnIndex,
  tasks,
  onRenameColumn,
  onDeleteColumn,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onOpenTaskDetails,
}) => {
  const [titleDraft, setTitleDraft] = useState(column.title);
  const { isOver, setNodeRef: setDroppableNodeRef } = useDroppable({
    id: `column-${column.id}`,
    data: {
      type: 'column',
      columnId: column.id,
      columnIndex,
      taskIndex: tasks.length,
    },
  });
  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `drag-column-${column.id}`,
    data: {
      type: 'column',
      columnId: column.id,
      columnIndex,
    },
  });

  const setNodeRef = (node: HTMLElement | null) => {
    setDroppableNodeRef(node);
    setDraggableNodeRef(node);
  };

  useEffect(() => {
    setTitleDraft(column.title);
  }, [column.title]);

  const commitTitle = () => {
    const nextTitle = titleDraft.trim();
    if (nextTitle && nextTitle !== column.title) {
      onRenameColumn(column.id, nextTitle);
      return;
    }

    if (!nextTitle) {
      setTitleDraft(column.title);
    }
  };

  return (
    <section
      ref={setNodeRef}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.7 : 1,
      }}
      className={[
        'flex h-full w-[280px] min-w-[280px] flex-col rounded-[1.5rem] border bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)] p-3 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition',
        isOver
          ? 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
          : 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)]',
      ].join(' ')}
    >
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          className="rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
          onPointerDown={(event) => event.stopPropagation()}
          {...listeners}
          {...attributes}
        >
          <GripVertical size={14} />
        </button>
        <input
          value={titleDraft}
          onChange={(event) => setTitleDraft(event.target.value)}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              (event.currentTarget as HTMLInputElement).blur();
            }
          }}
          className="flex-1 rounded-xl border border-transparent bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] focus:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)]"
        />
        <button
          type="button"
          onClick={() => onDeleteColumn(column.id)}
          disabled={tasks.length > 0}
          className="rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {tasks.map((task, index) => (
          <KanbanTask
            key={task.id}
            task={task}
            columnId={column.id}
            index={index}
            onUpdateTask={onUpdateTask}
            onDeleteTask={onDeleteTask}
            onOpenDetails={onOpenTaskDetails}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => onCreateTask(column.id)}
        className={[
          KANBAN_NEW_TASK_BUTTON_CLASS,
          KANBAN_NEW_TASK_BUTTON_IDLE_CLASS,
          KANBAN_NEW_TASK_BUTTON_HOVER_CLASS,
        ].join(' ')}
      >
        <Plus size={14} />
        New Task
      </button>
    </section>
  );
};
