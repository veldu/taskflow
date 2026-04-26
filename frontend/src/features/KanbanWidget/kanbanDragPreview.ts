import type { KanbanColumn, KanbanTaskEntity } from '../../types/widget';

export interface KanbanTaskDragState {
  activeTaskId: string;
  activeTask: KanbanTaskEntity;
  sourceColumnId: string;
  sourceIndex: number;
  targetColumnId: string;
  targetIndex: number;
}

export interface KanbanTaskPreviewLayout {
  previewTasksByColumn: Record<string, KanbanTaskEntity[]>;
  placeholderColumnId: string | null;
  placeholderIndex: number | null;
}

export interface KanbanColumnDragState {
  draggedColumnId: string;
  sourceIndex: number;
  targetIndex: number;
  pointerId: number;
  currentClientX: number;
  currentClientY: number;
  pointerOffsetX: number;
  pointerOffsetY: number;
  cardWidth: number;
  cardHeight: number;
  sourceRect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  };
}

export interface KanbanColumnPreviewLayout {
  previewColumns: Array<KanbanColumn | null>;
  placeholderIndex: number | null;
}

export const buildKanbanTaskPreviewLayout = (
  tasksByColumn: Record<string, KanbanTaskEntity[]>,
  dragState: KanbanTaskDragState | null,
): KanbanTaskPreviewLayout => {
  if (!dragState) {
    return {
      previewTasksByColumn: tasksByColumn,
      placeholderColumnId: null,
      placeholderIndex: null,
    };
  }

  const previewTasksByColumn = Object.fromEntries(
    Object.entries(tasksByColumn).map(([columnId, tasks]) => [
      columnId,
      tasks.filter((task) => task.id !== dragState.activeTaskId),
    ]),
  );

  const targetColumnTasks = previewTasksByColumn[dragState.targetColumnId] ?? [];
  const placeholderIndex = Math.max(0, Math.min(dragState.targetIndex, targetColumnTasks.length));

  if (!previewTasksByColumn[dragState.targetColumnId]) {
    previewTasksByColumn[dragState.targetColumnId] = targetColumnTasks;
  }

  return {
    previewTasksByColumn,
    placeholderColumnId: dragState.targetColumnId,
    placeholderIndex,
  };
};

export const buildKanbanColumnPreviewLayout = (
  columns: KanbanColumn[],
  dragState: KanbanColumnDragState | null,
): KanbanColumnPreviewLayout => {
  if (!dragState) {
    return {
      previewColumns: columns,
      placeholderIndex: null,
    };
  }

  const previewColumns: Array<KanbanColumn | null> = columns.filter((column) => column.id !== dragState.draggedColumnId);
  const placeholderIndex = Math.max(0, Math.min(dragState.targetIndex, previewColumns.length));

  previewColumns.splice(placeholderIndex, 0, null);

  return {
    previewColumns,
    placeholderIndex,
  };
};
