import React, { useEffect, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import type { KanbanColumn as KanbanColumnData, KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import { KanbanTask } from './KanbanTask';

const KANBAN_NEW_TASK_BUTTON_CLASS =
  'mt-3 flex items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

const KANBAN_NEW_TASK_BUTTON_IDLE_CLASS =
  '';

const KANBAN_NEW_TASK_BUTTON_HOVER_CLASS =
  'hover:brightness-105';

interface KanbanColumnProps {
  column: KanbanColumnData;
  columnIndex: number;
  tasks: KanbanTaskEntity[];
  taskTypesById: Record<string, TaskTypeEntity>;
  canEditColumn: boolean;
  onRenameColumn: (columnId: string, title: string) => void;
  onUpdateColumnColor: (columnId: string, color: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
  onUpdateTask: (taskId: string, title: string) => void;
  onToggleTaskComplete: (task: KanbanTaskEntity) => void;
  isTaskCompleted: (task: KanbanTaskEntity) => boolean;
  canToggleTaskComplete: (task: KanbanTaskEntity) => boolean;
  onDeleteTask: (taskId: string) => void;
  onOpenTaskDetails: (task: KanbanTaskEntity) => void;
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  column,
  columnIndex,
  tasks,
  taskTypesById,
  canEditColumn,
  onRenameColumn,
  onUpdateColumnColor,
  onDeleteColumn,
  onCreateTask,
  onUpdateTask,
  onToggleTaskComplete,
  isTaskCompleted,
  canToggleTaskComplete,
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
        borderColor: isOver ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.5)' : 'var(--surface-border)',
        background: isOver ? 'var(--surface-3)' : 'var(--surface-2)',
      }}
      className={[
        'flex h-full min-h-0 w-[280px] min-w-[280px] flex-col rounded-[1.5rem] border p-3 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition',
      ].join(' ')}
    >
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          className="shrink-0 rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
          onPointerDown={(event) => event.stopPropagation()}
          disabled={!canEditColumn}
          {...listeners}
          {...attributes}
        >
          <GripVertical size={14} />
        </button>
        {canEditColumn ? (
          <ColorPickerPopover
            color={column.color}
            onChange={(color) => onUpdateColumnColor(column.id, color)}
            title="Select state color"
            className="shrink-0"
            size="sm"
          />
        ) : (
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border"
            style={{ backgroundColor: column.color, borderColor: 'rgba(255,255,255,0.55)' }}
          />
        )}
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
          disabled={!canEditColumn}
          className="min-w-0 flex-1 rounded-xl border border-transparent bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] focus:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)]"
          style={{ background: 'var(--surface-1)' }}
        />
        <button
          type="button"
          onClick={() => onDeleteColumn(column.id)}
          disabled={!canEditColumn || tasks.length > 0}
          className="shrink-0 rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div
        data-kanban-column-scroll="true"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
        style={{ touchAction: 'pan-y' }}
      >
        {tasks.map((task, index) => (
          <KanbanTask
            key={task.id}
            task={task}
            columnId={column.id}
            index={index}
            taskType={task.task_type_id ? (taskTypesById[task.task_type_id] ?? null) : null}
            onUpdateTask={onUpdateTask}
            onToggleComplete={onToggleTaskComplete}
            onDeleteTask={onDeleteTask}
            onOpenDetails={onOpenTaskDetails}
            isCompleted={isTaskCompleted(task)}
            canToggleComplete={canToggleTaskComplete(task)}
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
        style={{
          borderColor: 'var(--surface-border)',
          background: 'var(--surface-3)',
        }}
      >
        <Plus size={14} />
        New Task
      </button>
    </section>
  );
};
