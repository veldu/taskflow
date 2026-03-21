import React, { useEffect, useMemo, useState } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { KanbanTaskEntity, KanbanTaskTag, KanbanWidgetConfig } from '../../types/widget';
import { KanbanBoard } from './KanbanBoard';
import { getOrderedKanbanColumns, groupTasksByColumn, mergeKanbanTags, normalizeKanbanConfig } from './kanbanUtils';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { TaskDetailsModal } from './TaskDetailsModal';

interface KanbanWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: KanbanWidgetConfig) => void;
}

const EMPTY_TASKS: KanbanTaskEntity[] = [];

export const KanbanWidget: React.FC<KanbanWidgetProps> = ({ widgetId, config, onConfigChange }) => {
  const [boardConfig, setBoardConfig] = useState<KanbanWidgetConfig>(() => normalizeKanbanConfig(config));
  const [selectedTask, setSelectedTask] = useState<KanbanTaskEntity | null>(null);
  const kanbanTasks = useWorkspaceStore((state) => state.kanbanTasksByBoard[widgetId] ?? EMPTY_TASKS);
  const isLoading = useWorkspaceStore((state) => state.kanbanTasksLoadingByBoard[widgetId] ?? false);
  const loadKanbanTasks = useWorkspaceStore((state) => state.loadKanbanTasks);
  const createKanbanTask = useWorkspaceStore((state) => state.createKanbanTask);
  const updateKanbanTask = useWorkspaceStore((state) => state.updateKanbanTask);
  const moveKanbanTask = useWorkspaceStore((state) => state.moveKanbanTask);
  const deleteKanbanTask = useWorkspaceStore((state) => state.deleteKanbanTask);

  useEffect(() => {
    setBoardConfig(normalizeKanbanConfig(config));
  }, [config]);

  useEffect(() => {
    if (!selectedTask) {
      return;
    }
    const nextSelectedTask = kanbanTasks.find((task) => task.id === selectedTask.id) ?? null;
    if (nextSelectedTask !== selectedTask) {
      setSelectedTask(nextSelectedTask);
    }
  }, [kanbanTasks, selectedTask]);

  useEffect(() => {
    void loadKanbanTasks(widgetId);
  }, [loadKanbanTasks, widgetId]);

  useEffect(() => {
    const mergedTagCatalog = mergeKanbanTags(
      boardConfig.tagCatalog,
      kanbanTasks.flatMap((task) => task.tags),
    );
    const changed = mergedTagCatalog.length !== boardConfig.tagCatalog.length
      || mergedTagCatalog.some((tag, index) => {
        const currentTag = boardConfig.tagCatalog[index];
        return !currentTag || currentTag.id !== tag.id || currentTag.label !== tag.label || currentTag.color !== tag.color;
      });

    if (!changed) {
      return;
    }

    commitConfig((prevConfig) => ({
      ...prevConfig,
      tagCatalog: mergeKanbanTags(prevConfig.tagCatalog, kanbanTasks.flatMap((task) => task.tags)),
    }));
  }, [boardConfig.tagCatalog, kanbanTasks]);

  const commitConfig = (updater: (prevConfig: KanbanWidgetConfig) => KanbanWidgetConfig) => {
    setBoardConfig((prevConfig) => {
      const nextConfig = updater(prevConfig);
      if (nextConfig === prevConfig) {
        return prevConfig;
      }
      onConfigChange(nextConfig);
      return nextConfig;
    });
  };

  const syncTagCatalog = (nextTags: KanbanTaskTag[]) => {
    const mergedTagCatalog = mergeKanbanTags(boardConfig.tagCatalog, nextTags);
    const changed = mergedTagCatalog.length !== boardConfig.tagCatalog.length
      || mergedTagCatalog.some((tag, index) => {
        const currentTag = boardConfig.tagCatalog[index];
        return !currentTag || currentTag.id !== tag.id || currentTag.label !== tag.label || currentTag.color !== tag.color;
      });

    if (!changed) {
      return;
    }

    commitConfig((prevConfig) => ({
      ...prevConfig,
      tagCatalog: mergeKanbanTags(prevConfig.tagCatalog, nextTags),
    }));
  };

  const handleCreateColumn = () => {
    commitConfig((prevConfig) => {
      const columnId = crypto.randomUUID();
      return {
        ...prevConfig,
        columnOrder: [...prevConfig.columnOrder, columnId],
        columns: {
          ...prevConfig.columns,
          [columnId]: {
            id: columnId,
            title: 'New Column',
          },
        },
      };
    });
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    commitConfig((prevConfig) => {
      const column = prevConfig.columns[columnId];
      if (!column) {
        return prevConfig;
      }

      return {
        ...prevConfig,
        columns: {
          ...prevConfig.columns,
          [columnId]: {
            ...column,
            title,
          },
        },
      };
    });
  };

  const handleDeleteColumn = (columnId: string) => {
    const hasTasks = kanbanTasks.some((task) => task.column_id === columnId);
    if (hasTasks) {
      return;
    }

    commitConfig((prevConfig) => {
      const column = prevConfig.columns[columnId];
      if (!column) {
        return prevConfig;
      }

      const nextColumnOrder = prevConfig.columnOrder.filter((currentColumnId) => currentColumnId !== columnId);
      if (nextColumnOrder.length === 0) {
        return prevConfig;
      }

      const nextColumns = { ...prevConfig.columns };
      delete nextColumns[columnId];

      return {
        ...prevConfig,
        columnOrder: nextColumnOrder,
        columns: nextColumns,
      };
    });
  };

  const handleCreateTask = (columnId: string) => {
    void createKanbanTask(widgetId, columnId);
  };

  const handleUpdateTask = (taskId: string, title: string) => {
    void updateKanbanTask(taskId, widgetId, { title });
  };

  const handleDeleteTask = (taskId: string) => {
    void deleteKanbanTask(taskId, widgetId);
  };

  const handleSaveTaskDetails = (taskId: string, patch: { title: string; description: string; due_date: string | null; tags: KanbanTaskTag[] }) => {
    syncTagCatalog(patch.tags);
    void updateKanbanTask(taskId, widgetId, patch);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;

    if (activeData?.type === 'column' && activeData.columnId && overData?.type === 'column' && overData.columnId) {
      const sourceColumnId = String(activeData.columnId);
      const targetColumnId = String(overData.columnId);

      if (sourceColumnId === targetColumnId) {
        return;
      }

      commitConfig((prevConfig) => {
        const sourceIndex = prevConfig.columnOrder.indexOf(sourceColumnId);
        const targetIndex = prevConfig.columnOrder.indexOf(targetColumnId);

        if (sourceIndex === -1 || targetIndex === -1) {
          return prevConfig;
        }

        const nextColumnOrder = [...prevConfig.columnOrder];
        const [movedColumnId] = nextColumnOrder.splice(sourceIndex, 1);
        nextColumnOrder.splice(targetIndex, 0, movedColumnId);

        return {
          ...prevConfig,
          columnOrder: nextColumnOrder,
        };
      });
      return;
    }

    if (activeData?.type !== 'task' || !activeData.taskId || !activeData.columnId || !overData?.columnId) {
      return;
    }

    const sourceColumnId = String(activeData.columnId);
    const targetColumnId = String(overData.columnId);
    const sourceIndex = Number(activeData.index ?? -1);
    const targetIndex = overData.type === 'task'
      ? Number(overData.index ?? 0)
      : Number(overData.taskIndex ?? tasksByColumn[targetColumnId]?.length ?? 0);

    if (overData.type === 'task' && overData.taskId === activeData.taskId) {
      return;
    }
    if (sourceColumnId === targetColumnId && sourceIndex === targetIndex) {
      return;
    }

    void moveKanbanTask(String(activeData.taskId), widgetId, targetColumnId, targetIndex);
  };

  const orderedColumns = getOrderedKanbanColumns(boardConfig);
  const tasksByColumn = groupTasksByColumn(orderedColumns, kanbanTasks);
  const availableTags = useMemo<KanbanTaskTag[]>(() => {
    const taskTags = kanbanTasks.flatMap((task) => task.tags);
    return mergeKanbanTags(boardConfig.tagCatalog, taskTags);
  }, [boardConfig.tagCatalog, kanbanTasks]);

  return (
    <div className="h-full">
      <KanbanBoard
        columns={orderedColumns}
        tasksByColumn={tasksByColumn}
        isLoading={isLoading}
        onCreateColumn={handleCreateColumn}
        onRenameColumn={handleRenameColumn}
        onDeleteColumn={handleDeleteColumn}
        onCreateTask={handleCreateTask}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
        onOpenTaskDetails={setSelectedTask}
        onDragEnd={handleDragEnd}
      />
      <TaskDetailsModal
        isOpen={selectedTask !== null}
        task={selectedTask}
        availableTags={availableTags}
        onClose={() => setSelectedTask(null)}
        onSave={handleSaveTaskDetails}
      />
    </div>
  );
};
