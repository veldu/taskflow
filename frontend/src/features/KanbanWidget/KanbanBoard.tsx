import React, { useEffect, useRef } from 'react';
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import type { KanbanColumn as KanbanColumnData, KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import { KanbanColumn } from './KanbanColumn';

interface KanbanBoardProps {
  columns: KanbanColumnData[];
  tasksByColumn: Record<string, KanbanTaskEntity[]>;
  taskTypesById: Record<string, TaskTypeEntity>;
  isLoading: boolean;
  canEditColumns: boolean;
  onCreateColumn: () => void;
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
  onDragEnd: (event: DragEndEvent) => void;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  columns,
  tasksByColumn,
  taskTypesById,
  isLoading,
  canEditColumns,
  onCreateColumn,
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
  onDragEnd,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }

    const handleBoardWheel = (event: WheelEvent) => {
      const target = event.target;
      const scrollColumn = target instanceof Element
        ? target.closest('[data-kanban-column-scroll="true"]')
        : null;
      const isVerticalGesture = Math.abs(event.deltaY) >= Math.abs(event.deltaX);

      if (scrollColumn && isVerticalGesture) {
        return;
      }

      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (delta === 0) {
        return;
      }

      const { scrollLeft, clientWidth, scrollWidth } = container;
      const maxScrollLeft = scrollWidth - clientWidth;
      if (maxScrollLeft <= 0) {
        return;
      }

      const nextScrollLeft = scrollLeft + delta;
      const canScroll = (delta < 0 && scrollLeft > 0) || (delta > 0 && scrollLeft < maxScrollLeft);
      if (!canScroll) {
        return;
      }

      event.preventDefault();
      container.scrollLeft = Math.max(0, Math.min(maxScrollLeft, nextScrollLeft));
    };

    container.addEventListener('wheel', handleBoardWheel, { passive: false });

    return () => {
      container.removeEventListener('wheel', handleBoardWheel);
    };
  }, []);

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div
        ref={scrollContainerRef}
        className="custom-scrollbar flex h-full overflow-x-auto overflow-y-hidden pb-1"
      >
        <div className="flex h-full min-w-max gap-4">
          {columns.map((column, columnIndex) => (
            <KanbanColumn
              key={column.id}
              column={column}
              columnIndex={columnIndex}
              tasks={tasksByColumn[column.id] ?? []}
              taskTypesById={taskTypesById}
              canEditColumn={canEditColumns}
              onRenameColumn={onRenameColumn}
              onUpdateColumnColor={onUpdateColumnColor}
              onDeleteColumn={onDeleteColumn}
              onCreateTask={onCreateTask}
              onUpdateTask={onUpdateTask}
              onToggleTaskComplete={onToggleTaskComplete}
              isTaskCompleted={isTaskCompleted}
              canToggleTaskComplete={canToggleTaskComplete}
              onDeleteTask={onDeleteTask}
              onOpenTaskDetails={onOpenTaskDetails}
            />
          ))}

          <button
            type="button"
            onClick={onCreateColumn}
            disabled={!canEditColumns}
            className="flex h-full min-h-[120px] w-[280px] min-w-[280px] items-center justify-center gap-2 rounded-[1.5rem] border border-dashed text-sm font-semibold text-[var(--text-primary)] transition hover:scale-[1.01]"
            style={{
              borderColor: 'var(--surface-border)',
              background: 'var(--surface-1)',
            }}
          >
            <Plus size={16} />
            {canEditColumns ? 'Add Column' : 'Shared Workflow'}
          </button>
        </div>
      </div>
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { height: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
      `}</style>
      {isLoading ? (
        <p className="mt-3 text-xs font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)]">
          Loading tasks...
        </p>
      ) : null}
    </DndContext>
  );
};
