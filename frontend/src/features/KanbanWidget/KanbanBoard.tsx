import React from 'react';
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import type { KanbanColumn as KanbanColumnData, KanbanTaskEntity } from '../../types/widget';
import { KanbanColumn } from './KanbanColumn';

interface KanbanBoardProps {
  columns: KanbanColumnData[];
  tasksByColumn: Record<string, KanbanTaskEntity[]>;
  isLoading: boolean;
  onCreateColumn: () => void;
  onRenameColumn: (columnId: string, title: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
  onUpdateTask: (taskId: string, title: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenTaskDetails: (task: KanbanTaskEntity) => void;
  onDragEnd: (event: DragEndEvent) => void;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  columns,
  tasksByColumn,
  isLoading,
  onCreateColumn,
  onRenameColumn,
  onDeleteColumn,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onOpenTaskDetails,
  onDragEnd,
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="flex h-full overflow-x-auto overflow-y-hidden pb-1">
        <div className="flex h-full min-w-max gap-4">
          {columns.map((column, columnIndex) => (
            <KanbanColumn
              key={column.id}
              column={column}
              columnIndex={columnIndex}
              tasks={tasksByColumn[column.id] ?? []}
              onRenameColumn={onRenameColumn}
              onDeleteColumn={onDeleteColumn}
              onCreateTask={onCreateTask}
              onUpdateTask={onUpdateTask}
              onDeleteTask={onDeleteTask}
              onOpenTaskDetails={onOpenTaskDetails}
            />
          ))}

          <button
            type="button"
            onClick={onCreateColumn}
            className="flex h-full min-h-[120px] w-[280px] min-w-[280px] items-center justify-center gap-2 rounded-[1.5rem] border border-dashed border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.26)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)]"
          >
            <Plus size={16} />
            Add Column
          </button>
        </div>
      </div>
      {isLoading ? (
        <p className="mt-3 text-xs font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)]">
          Loading tasks...
        </p>
      ) : null}
    </DndContext>
  );
};
