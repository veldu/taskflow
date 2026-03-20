import React, { useEffect, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Plus, Trash2 } from 'lucide-react';
import type { KanbanColumn as KanbanColumnData, KanbanTask as KanbanTaskData } from '../../types/widget';
import { KanbanTask } from './KanbanTask';

interface KanbanColumnProps {
  column: KanbanColumnData;
  tasks: KanbanTaskData[];
  onRenameColumn: (columnId: string, title: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
  onUpdateTask: (taskId: string, content: string) => void;
  onDeleteTask: (taskId: string) => void;
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  column,
  tasks,
  onRenameColumn,
  onDeleteColumn,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}) => {
  const [titleDraft, setTitleDraft] = useState(column.title);
  const { isOver, setNodeRef } = useDroppable({
    id: `column-${column.id}`,
    data: {
      type: 'column',
      columnId: column.id,
    },
  });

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
      className={[
        'flex h-full w-[280px] min-w-[280px] flex-col rounded-[1.5rem] border bg-[rgba(255,255,255,0.72)] p-3 shadow-sm backdrop-blur-xl transition',
        isOver
          ? 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)] shadow-lg'
          : 'border-[rgba(0,0,0,0.06)]',
      ].join(' ')}
    >
      <div className="mb-3 flex items-center gap-2">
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
          className="flex-1 rounded-xl bg-black/[0.04] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
        />
        <button
          type="button"
          onClick={() => onDeleteColumn(column.id)}
          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-500"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {tasks.map((task) => (
          <KanbanTask
            key={task.id}
            task={task}
            columnId={column.id}
            onUpdateTask={onUpdateTask}
            onDeleteTask={onDeleteTask}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => onCreateTask(column.id)}
        className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-black/10 bg-black/[0.03] px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-black/[0.06]"
      >
        <Plus size={14} />
        Nueva tarea
      </button>
    </section>
  );
};
