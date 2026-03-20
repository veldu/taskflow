import React, { useEffect, useState } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { KanbanWidgetConfig } from '../../types/widget';
import { KanbanBoard } from './KanbanBoard';
import { normalizeKanbanConfig } from './kanbanUtils';

interface KanbanWidgetProps {
  config?: unknown;
  onConfigChange: (config: KanbanWidgetConfig) => void;
}

const moveTask = (
  prevConfig: KanbanWidgetConfig,
  taskId: string,
  sourceColumnId: string,
  targetColumnId: string,
  targetTaskId?: string,
): KanbanWidgetConfig => {
  const sourceColumn = prevConfig.columns[sourceColumnId];
  const targetColumn = prevConfig.columns[targetColumnId];

  if (!sourceColumn || !targetColumn) {
    return prevConfig;
  }

  const nextColumns = { ...prevConfig.columns };
  const sourceTaskIds = sourceColumn.taskIds.filter((currentTaskId) => currentTaskId !== taskId);
  const targetTaskIds =
    sourceColumnId === targetColumnId
      ? [...sourceTaskIds]
      : targetColumn.taskIds.filter((currentTaskId) => currentTaskId !== taskId);
  const insertionIndex =
    targetTaskId !== undefined ? Math.max(targetTaskIds.indexOf(targetTaskId), 0) : targetTaskIds.length;

  targetTaskIds.splice(insertionIndex, 0, taskId);

  nextColumns[sourceColumnId] = {
    ...sourceColumn,
    taskIds: sourceTaskIds,
  };
  nextColumns[targetColumnId] = {
    ...targetColumn,
    taskIds: targetTaskIds,
  };

  return {
    ...prevConfig,
    columns: nextColumns,
  };
};

export const KanbanWidget: React.FC<KanbanWidgetProps> = ({ config, onConfigChange }) => {
  const [boardConfig, setBoardConfig] = useState<KanbanWidgetConfig>(() => normalizeKanbanConfig(config));

  useEffect(() => {
    setBoardConfig(normalizeKanbanConfig(config));
  }, [config]);

  const commitConfig = (updater: (prevConfig: KanbanWidgetConfig) => KanbanWidgetConfig) => {
    setBoardConfig((prevConfig) => {
      const nextConfig = updater(prevConfig);
      onConfigChange(nextConfig);
      return nextConfig;
    });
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
            title: 'Nueva columna',
            taskIds: [],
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
    commitConfig((prevConfig) => {
      const column = prevConfig.columns[columnId];
      if (!column) {
        return prevConfig;
      }

      const nextColumnOrder = prevConfig.columnOrder.filter((currentColumnId) => currentColumnId !== columnId);
      if (nextColumnOrder.length === 0) {
        return prevConfig;
      }

      const nextTasks = { ...prevConfig.tasks };
      for (const taskId of column.taskIds) {
        delete nextTasks[taskId];
      }

      const nextColumns = { ...prevConfig.columns };
      delete nextColumns[columnId];

      return {
        ...prevConfig,
        columnOrder: nextColumnOrder,
        columns: nextColumns,
        tasks: nextTasks,
      };
    });
  };

  const handleCreateTask = (columnId: string) => {
    commitConfig((prevConfig) => {
      const column = prevConfig.columns[columnId];
      if (!column) {
        return prevConfig;
      }

      const taskId = crypto.randomUUID();
      return {
        ...prevConfig,
        columns: {
          ...prevConfig.columns,
          [columnId]: {
            ...column,
            taskIds: [...column.taskIds, taskId],
          },
        },
        tasks: {
          ...prevConfig.tasks,
          [taskId]: {
            id: taskId,
            content: 'Nueva tarea',
            createdAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const handleUpdateTask = (taskId: string, content: string) => {
    commitConfig((prevConfig) => {
      const task = prevConfig.tasks[taskId];
      if (!task) {
        return prevConfig;
      }

      return {
        ...prevConfig,
        tasks: {
          ...prevConfig.tasks,
          [taskId]: {
            ...task,
            content,
          },
        },
      };
    });
  };

  const handleDeleteTask = (taskId: string) => {
    commitConfig((prevConfig) => {
      if (!prevConfig.tasks[taskId]) {
        return prevConfig;
      }

      const nextTasks = { ...prevConfig.tasks };
      delete nextTasks[taskId];

      const nextColumns = Object.fromEntries(
        Object.entries(prevConfig.columns).map(([columnId, column]) => [
          columnId,
          {
            ...column,
            taskIds: column.taskIds.filter((currentTaskId) => currentTaskId !== taskId),
          },
        ]),
      );

      return {
        ...prevConfig,
        columns: nextColumns,
        tasks: nextTasks,
      };
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;

    if (activeData?.type !== 'task' || !activeData.taskId || !activeData.columnId || !overData?.columnId) {
      return;
    }

    if (overData.type === 'task' && overData.taskId === activeData.taskId) {
      return;
    }

    commitConfig((prevConfig) =>
      moveTask(
        prevConfig,
        String(activeData.taskId),
        String(activeData.columnId),
        String(overData.columnId),
        overData.type === 'task' ? String(overData.taskId) : undefined,
      ),
    );
  };

  return (
    <div className="h-full">
      <KanbanBoard
        config={boardConfig}
        onCreateColumn={handleCreateColumn}
        onRenameColumn={handleRenameColumn}
        onDeleteColumn={handleDeleteColumn}
        onCreateTask={handleCreateTask}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
        onDragEnd={handleDragEnd}
      />
    </div>
  );
};
