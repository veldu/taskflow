import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { KanbanTaskEntity, KanbanTaskTag, KanbanWidgetConfig } from '../../types/widget';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { KanbanBoard } from './KanbanBoard';
import { getOrderedKanbanColumns, groupTasksByColumn, mergeKanbanTags, normalizeKanbanConfig } from './kanbanUtils';
import { TaskDetailsModal } from '../tasks/TaskDetailsModal';
import { canToggleTaskCompletionForDefinition, isTaskCompletedForDefinition } from '../tasks/taskWorkflowUtils';
import { useKanbanStore } from '../../store/useKanbanStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface KanbanWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: KanbanWidgetConfig) => void;
  renderSettings?: boolean;
}

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const COMPLETION_MODE_ITEMS: DropdownSelectItem[] = [
  {
    id: 'manual',
    label: 'Manual',
    description: 'The check marks the task as done without moving it to another column.',
  },
  {
    id: 'workflow_terminal',
    label: 'Workflow Terminal',
    description: 'A task is considered completed when it enters a done-type column.',
  },
];

export const KanbanWidget: React.FC<KanbanWidgetProps> = ({ widgetId, config, onConfigChange, renderSettings = false }) => {
  const [boardConfig, setBoardConfig] = useState<KanbanWidgetConfig>(() => normalizeKanbanConfig(config));
  const boardConfigRef = useRef(boardConfig);
  const [selectedTask, setSelectedTask] = useState<KanbanTaskEntity | null>(null);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const isLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const createKanbanTask = useKanbanStore((state) => state.createKanbanTask);
  const updateKanbanTask = useKanbanStore((state) => state.updateKanbanTask);
  const moveKanbanTask = useKanbanStore((state) => state.moveKanbanTask);
  const deleteKanbanTask = useKanbanStore((state) => state.deleteKanbanTask);
  const kanbanTasks = useMemo(
    () => workspaceTasks.filter((task) => task.board_widget_id === widgetId),
    [widgetId, workspaceTasks],
  );

  useEffect(() => {
    setBoardConfig(normalizeKanbanConfig(config));
  }, [config]);

  useEffect(() => {
    boardConfigRef.current = boardConfig;
  }, [boardConfig]);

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
    if (!activeWorkspaceId) {
      return;
    }
    void loadWorkspaceTasks(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceTasks]);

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
    const prevConfig = boardConfigRef.current;
    const nextConfig = updater(prevConfig);
    if (nextConfig === prevConfig) {
      return;
    }
    boardConfigRef.current = nextConfig;
    setBoardConfig(nextConfig);
    onConfigChange(nextConfig);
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
      const nextIndex = prevConfig.columnOrder.length;
      return {
        ...prevConfig,
        columnOrder: [...prevConfig.columnOrder, columnId],
        columns: {
          ...prevConfig.columns,
          [columnId]: {
            id: columnId,
            title: 'New Column',
            color: '#94a3b8',
            kind: nextIndex === 0 ? 'pending' : 'active',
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

  const handleUpdateColumnColor = (columnId: string, color: string) => {
    commitConfig((prevConfig) => {
      const column = prevConfig.columns[columnId];
      if (!column || column.color === color) {
        return prevConfig;
      }

      return {
        ...prevConfig,
        columns: {
          ...prevConfig.columns,
          [columnId]: {
            ...column,
            color,
          },
        },
      };
    });
  };

  const handleCreateTask = (columnId: string) => {
    void createKanbanTask(widgetId, columnId);
  };

  const handleUpdateTask = (taskId: string, title: string) => {
    void updateKanbanTask(taskId, widgetId, { title });
  };

  const taskWorkflowDefinition = {
    columns: boardConfig.columns,
    columnOrder: boardConfig.columnOrder,
    completionMode: boardConfig.completionMode ?? 'manual',
  } as const;

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!canToggleTaskCompletionForDefinition(taskWorkflowDefinition)) {
      return;
    }

    void updateKanbanTask(task.id, widgetId, { completed: !task.completed });
  };

  const handleChangeCompletionMode = (nextModeId: string) => {
    const nextMode = nextModeId === 'workflow_terminal' ? 'workflow_terminal' : 'manual';
    const previousDefinition = taskWorkflowDefinition;

    commitConfig((prevConfig) => {
      if ((prevConfig.completionMode ?? 'manual') === nextMode) {
        return prevConfig;
      }

      return {
        ...prevConfig,
        completionMode: nextMode,
      };
    });

    if (previousDefinition.completionMode === 'workflow_terminal' && nextMode === 'manual') {
      for (const task of kanbanTasks) {
        const derivedCompleted = isTaskCompletedForDefinition(task, previousDefinition);
        if (task.completed === derivedCompleted) {
          continue;
        }

        void updateKanbanTask(task.id, widgetId, { completed: derivedCompleted });
      }
    }
  };

  const handleDeleteTask = (taskId: string) => {
    void deleteKanbanTask(taskId, widgetId);
  };

  const handleSaveTaskDetails = (taskId: string, patch: { title: string; description: string; due_date: string | null; tags: KanbanTaskTag[]; current_state_id: string }) => {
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

  if (renderSettings) {
    return (
      <div className="space-y-3">
        <div className="max-w-[17rem]">
          <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Completion
          </p>
          <DropdownSelect
            menuTitle="Completion Mode"
            items={COMPLETION_MODE_ITEMS}
            selectedId={boardConfig.completionMode ?? 'manual'}
            onSelect={handleChangeCompletionMode}
          />
        </div>
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          {boardConfig.completionMode === 'workflow_terminal'
            ? 'The check becomes read-only and a task is considered completed when it is in a done column.'
            : 'The check works as a Trello-style manual shortcut and does not depend on the workflow.'}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full">
      <KanbanBoard
        columns={orderedColumns}
        tasksByColumn={tasksByColumn}
        isLoading={isLoading}
        onCreateColumn={handleCreateColumn}
        onRenameColumn={handleRenameColumn}
        onUpdateColumnColor={handleUpdateColumnColor}
        onDeleteColumn={handleDeleteColumn}
        onCreateTask={handleCreateTask}
        onUpdateTask={handleUpdateTask}
        onToggleTaskComplete={handleToggleTaskComplete}
        isTaskCompleted={(task) => isTaskCompletedForDefinition(task, taskWorkflowDefinition)}
        canToggleTaskComplete={() => canToggleTaskCompletionForDefinition(taskWorkflowDefinition)}
        onDeleteTask={handleDeleteTask}
        onOpenTaskDetails={setSelectedTask}
        onDragEnd={handleDragEnd}
      />
      <TaskDetailsModal
        isOpen={selectedTask !== null}
        task={selectedTask}
        columns={boardConfig.columns}
        columnOrder={boardConfig.columnOrder}
        availableTags={availableTags}
        onClose={() => setSelectedTask(null)}
        onSave={handleSaveTaskDetails}
      />
    </div>
  );
};
