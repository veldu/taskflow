import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { KanbanColumn as KanbanColumnData, KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import { KanbanColumn, KanbanColumnDragGhost, KanbanColumnPlaceholder } from './KanbanColumn';
import { KanbanTaskDragGhost } from './KanbanTask';

const KANBAN_END_SPACER_WIDTH = 120;

interface KanbanBoardProps {
  columns: Array<KanbanColumnData | null>;
  columnIndexById: Record<string, number>;
  tasksByColumn: Record<string, KanbanTaskEntity[]>;
  taskTypesById: Record<string, TaskTypeEntity>;
  isLoading: boolean;
  canEditColumns: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onCreateColumn: () => void;
  onRenameColumn: (columnId: string, title: string) => void;
  onUpdateColumnColor: (columnId: string, color: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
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
  onToggleTaskComplete: (task: KanbanTaskEntity) => void;
  isTaskCompleted: (task: KanbanTaskEntity) => boolean;
  canToggleTaskComplete: (task: KanbanTaskEntity) => boolean;
  onDeleteTask: (taskId: string) => void;
  onOpenTaskDetails: (task: KanbanTaskEntity) => void;
  onColumnMovePointerDown?: (payload: {
    pointerId: number;
    columnId: string;
    index: number;
    clientX: number;
    clientY: number;
    pointerOffsetX: number;
    pointerOffsetY: number;
    cardWidth: number;
    cardHeight: number;
  }) => void;
  activeDragColumn: KanbanColumnData | null;
  dragColumnGhostStyle: React.CSSProperties | null;
  dragColumnWidth: number | null;
  activeDragTask: KanbanTaskEntity | null;
  dragGhostStyle: React.CSSProperties | null;
  dragCardWidth: number | null;
  dragTargetColumnId: string | null;
  isTaskDragTargetInvalid: boolean;
  placeholderColumnId: string | null;
  placeholderIndex: number | null;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  columns,
  columnIndexById,
  tasksByColumn,
  taskTypesById,
  isLoading,
  canEditColumns,
  scrollContainerRef,
  onCreateColumn,
  onRenameColumn,
  onUpdateColumnColor,
  onDeleteColumn,
  onCreateTask,
  onMovePointerDown,
  onUpdateTask,
  onToggleTaskComplete,
  isTaskCompleted,
  canToggleTaskComplete,
  onDeleteTask,
  onOpenTaskDetails,
  onColumnMovePointerDown,
  activeDragColumn,
  dragColumnGhostStyle,
  dragColumnWidth,
  activeDragTask,
  dragGhostStyle,
  dragCardWidth,
  dragTargetColumnId,
  isTaskDragTargetInvalid,
  placeholderColumnId,
  placeholderIndex,
}) => {
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollHideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }

    const handleBoardScroll = () => {
      setIsScrolling(true);
      if (scrollHideTimerRef.current) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
      scrollHideTimerRef.current = window.setTimeout(() => {
        setIsScrolling(false);
        scrollHideTimerRef.current = null;
      }, 700);
    };

    container.addEventListener('scroll', handleBoardScroll);

    return () => {
      container.removeEventListener('scroll', handleBoardScroll);
      if (scrollHideTimerRef.current) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
    };
  }, [scrollContainerRef]);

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
  }, [scrollContainerRef]);

  const activeDragTaskType = activeDragTask?.task_type_id
    ? (taskTypesById[activeDragTask.task_type_id] ?? null)
    : null;

  return (
    <div
      ref={scrollContainerRef}
      className={`kanban-scrollbar relative flex h-full overflow-x-auto overflow-y-hidden pb-1${isScrolling ? ' is-scrolling' : ''}`}
    >
      <div data-kanban-board-track="true" className="flex h-full min-w-max gap-4">
        {columns.map((column, renderIndex) => {
          if (!column) {
            return (
              <KanbanColumnPlaceholder
                key={`kanban-column-placeholder-${renderIndex}`}
                width={dragColumnWidth ?? 280}
              />
            );
          }

          const columnIndex = columnIndexById[column.id] ?? renderIndex;

          return (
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
              onTaskMovePointerDown={onMovePointerDown}
              onColumnMovePointerDown={onColumnMovePointerDown}
              onUpdateTask={onUpdateTask}
              onToggleTaskComplete={onToggleTaskComplete}
              isTaskCompleted={isTaskCompleted}
              canToggleTaskComplete={canToggleTaskComplete}
              onDeleteTask={onDeleteTask}
              onOpenTaskDetails={onOpenTaskDetails}
              placeholderIndex={placeholderColumnId === column.id ? placeholderIndex : null}
              draggedTask={activeDragTask}
              isTaskDragTargetInvalid={isTaskDragTargetInvalid && dragTargetColumnId === column.id}
            />
          );
        })}

        <button
          type="button"
          onClick={onCreateColumn}
          disabled={!canEditColumns}
          data-kanban-board-end="true"
          className="flex h-full min-h-[120px] w-[280px] min-w-[280px] items-center justify-center gap-2 rounded-[1.5rem] border border-dashed text-sm font-semibold text-[var(--text-primary)]"
          style={{
            borderColor: 'var(--surface-border)',
            background: 'var(--surface-1)',
          }}
        >
          <Plus size={16} />
          {canEditColumns ? 'Add Column' : 'Shared Workflow'}
        </button>

        <div
          aria-hidden="true"
          className="h-full shrink-0"
          style={{ width: KANBAN_END_SPACER_WIDTH, minWidth: KANBAN_END_SPACER_WIDTH }}
        />
      </div>

      {dragColumnGhostStyle && activeDragColumn ? (
        <div
          className="pointer-events-none absolute left-0 top-0 z-[80]"
          style={dragColumnGhostStyle}
        >
          <KanbanColumnDragGhost
            column={activeDragColumn}
            width={dragColumnWidth ?? undefined}
          />
        </div>
      ) : null}

      {dragGhostStyle && activeDragTask ? (
        <div
          className="pointer-events-none absolute left-0 top-0 z-[80]"
          style={dragGhostStyle}
        >
          <KanbanTaskDragGhost
            task={activeDragTask}
            taskType={activeDragTaskType}
            isCompleted={isTaskCompleted(activeDragTask)}
            width={dragCardWidth ?? undefined}
          />
        </div>
      ) : null}

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { height: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
      `}</style>
      {isLoading ? (
        <p className="mt-3 text-xs font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)]">
          Loading tasks...
        </p>
      ) : null}
    </div>
  );
};
