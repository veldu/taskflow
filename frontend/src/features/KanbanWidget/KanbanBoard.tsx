import React from 'react';
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Plus } from 'lucide-react';
import type { KanbanWidgetConfig } from '../../types/widget';
import { KanbanColumn } from './KanbanColumn';

interface KanbanBoardProps {
  config: KanbanWidgetConfig;
  onCreateColumn: () => void;
  onRenameColumn: (columnId: string, title: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
  onUpdateTask: (taskId: string, content: string) => void;
  onDeleteTask: (taskId: string) => void;
  onDragEnd: (event: DragEndEvent) => void;
}

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  config,
  onCreateColumn,
  onRenameColumn,
  onDeleteColumn,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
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
          {config.columnOrder.map((columnId) => {
            const column = config.columns[columnId];
            if (!column) {
              return null;
            }

            const tasks = column.taskIds
              .map((taskId) => config.tasks[taskId])
              .filter((task): task is NonNullable<typeof task> => task !== undefined);

            return (
              <KanbanColumn
                key={column.id}
                column={column}
                tasks={tasks}
                onRenameColumn={onRenameColumn}
                onDeleteColumn={onDeleteColumn}
                onCreateTask={onCreateTask}
                onUpdateTask={onUpdateTask}
                onDeleteTask={onDeleteTask}
              />
            );
          })}

          <button
            type="button"
            onClick={onCreateColumn}
            className="flex h-full min-h-[120px] w-[280px] min-w-[280px] items-center justify-center gap-2 rounded-[1.5rem] border border-dashed border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)]"
          >
            <Plus size={16} />
            Añadir columna
          </button>
        </div>
      </div>
    </DndContext>
  );
};
