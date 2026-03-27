import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { KanbanTaskEntity, KanbanWidgetConfig } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { KanbanBoard } from './KanbanBoard';
import { getOrderedKanbanColumns, groupTasksByColumn, mergeKanbanTags, normalizeKanbanConfig } from './kanbanUtils';
import {
  canToggleTaskCompletionForDefinition,
  isTaskCompletedForDefinition,
  type TaskWorkflowDefinition,
} from '../tasks/taskWorkflowUtils';
import { buildKanbanConfigFromWorkflow } from '../workflows/workflowPresentation';
import { useKanbanStore } from '../../store/useKanbanStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';

interface KanbanWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: KanbanWidgetConfig) => void;
  renderSettings?: boolean;
}

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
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

const getResolvedBoardWorkflowId = (widgetId: string, boardConfig: KanbanWidgetConfig): string =>
  boardConfig.workflowId?.trim() || widgetId;

const getReusableWorkflowCompletionMode = (
  workflow: WorkflowEntity | null,
): KanbanWidgetConfig['completionMode'] =>
  workflow?.states.some((state) => state.category === 'done') ? 'workflow_terminal' : 'manual';

export const KanbanWidget: React.FC<KanbanWidgetProps> = ({ widgetId, config, onConfigChange, renderSettings = false }) => {
  const [boardConfig, setBoardConfig] = useState<KanbanWidgetConfig>(() => normalizeKanbanConfig(config));
  const boardConfigRef = useRef(boardConfig);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workflowBuilderWidget = useWorkspaceStore((state) => {
    if (!activeWorkspaceId) {
      return null;
    }

    return state.workspaces
      .find((workspace) => workspace.id === activeWorkspaceId)
      ?.widgets.find((widget) => widget.type === 'workflow_builder') ?? null;
  });
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const taskTypesLoading = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const taskTypesLoaded = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTaskTypes = useTaskTypeStore((state) => state.loadWorkspaceTaskTypes);
  const loadWorkspaceWorkflows = useWorkflowStore((state) => state.loadWorkspaceWorkflows);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workflowsLoading = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const workflowsLoaded = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadKanbanTasks = useKanbanStore((state) => state.loadKanbanTasks);
  const createKanbanTask = useKanbanStore((state) => state.createKanbanTask);
  const updateKanbanTask = useKanbanStore((state) => state.updateKanbanTask);
  const moveKanbanTask = useKanbanStore((state) => state.moveKanbanTask);
  const deleteKanbanTask = useKanbanStore((state) => state.deleteKanbanTask);
  const addWidget = useWidgetStore((state) => state.addWidget);
  const bringWidgetToFront = useWidgetStore((state) => state.bringWidgetToFront);
  const updateWidgetConfig = useWidgetStore((state) => state.updateWidgetConfig);
  const boardWorkflowId = useMemo(
    () => getResolvedBoardWorkflowId(widgetId, boardConfig),
    [boardConfig, widgetId],
  );
  const reusableWorkflows = useMemo(
    () => workspaceWorkflows.filter((workflow) => workflow.mode === 'reusable'),
    [workspaceWorkflows],
  );
  const isReusableWorkflowLinked = Boolean(boardConfig.workflowId);
  const selectedReusableWorkflow = useMemo(
    () => (boardConfig.workflowId ? reusableWorkflows.find((workflow) => workflow.id === boardConfig.workflowId) ?? null : null),
    [boardConfig.workflowId, reusableWorkflows],
  );
  const effectiveCompletionMode = isReusableWorkflowLinked
    ? getReusableWorkflowCompletionMode(selectedReusableWorkflow)
    : (boardConfig.completionMode ?? 'manual');
  const selectedBoardTaskTypeIds = useMemo(
    () => boardConfig.taskTypeIds.filter((taskTypeId) => workspaceTaskTypes.some((taskType) => taskType.id === taskTypeId)),
    [boardConfig.taskTypeIds, workspaceTaskTypes],
  );
  const taskTypesById = useMemo(
    () => Object.fromEntries(workspaceTaskTypes.map((taskType) => [taskType.id, taskType])),
    [workspaceTaskTypes],
  );
  const allWorkflowTasks = useMemo(
    () => workspaceTasks.filter((task) => task.workflow_id === boardWorkflowId),
    [boardWorkflowId, workspaceTasks],
  );
  const kanbanTasks = useMemo(
    () => (
      selectedBoardTaskTypeIds.length === 0
        ? allWorkflowTasks
        : allWorkflowTasks.filter((task) => task.task_type_id !== null && selectedBoardTaskTypeIds.includes(task.task_type_id))
    ),
    [allWorkflowTasks, selectedBoardTaskTypeIds],
  );
  const workflowSourceItems = useMemo<DropdownSelectItem[]>(() => ([
    {
      id: '',
      label: 'Board-local workflow',
      description: 'Columns are owned by this kanban and edited directly here.',
    },
    ...reusableWorkflows.map((workflow) => ({
      id: workflow.id,
      label: workflow.name,
      description: `${workflow.states.length} states`,
    })),
  ]), [reusableWorkflows]);
  const boardTaskTypes = useMemo(
    () => selectedBoardTaskTypeIds
      .map((taskTypeId) => taskTypesById[taskTypeId])
      .filter((taskType): taskType is (typeof workspaceTaskTypes)[number] => taskType !== undefined),
    [selectedBoardTaskTypeIds, taskTypesById, workspaceTaskTypes],
  );
  const isBoardDataLoading = Boolean(
    activeWorkspaceId
    && (
      tasksLoading
      || taskTypesLoading
      || workflowsLoading
      || !tasksLoaded
      || !taskTypesLoaded
      || !workflowsLoaded
    ),
  );
  const defaultBoardTaskTypeId = selectedBoardTaskTypeIds[0] ?? null;
  const workflowBuilderTargetId = boardConfig.workflowId ?? reusableWorkflows[0]?.id ?? null;

  useEffect(() => {
    setBoardConfig(normalizeKanbanConfig(config));
  }, [config]);

  useEffect(() => {
    boardConfigRef.current = boardConfig;
  }, [boardConfig]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void loadWorkspaceTasks(activeWorkspaceId);
    void loadWorkspaceTaskTypes(activeWorkspaceId);
    void loadWorkspaceWorkflows(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceTaskTypes, loadWorkspaceTasks, loadWorkspaceWorkflows]);

  useEffect(() => {
    void loadKanbanTasks(widgetId, true);
  }, [boardWorkflowId, boardConfig.taskTypeIds, loadKanbanTasks, widgetId]);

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

  const handleCreateColumn = () => {
    if (isReusableWorkflowLinked) {
      return;
    }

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
    if (isReusableWorkflowLinked) {
      return;
    }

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
    if (isReusableWorkflowLinked) {
      return;
    }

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
    if (isReusableWorkflowLinked) {
      return;
    }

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
    void createKanbanTask(widgetId, columnId, defaultBoardTaskTypeId);
  };

  const handleUpdateTask = (taskId: string, title: string) => {
    void updateKanbanTask(taskId, widgetId, { title });
  };

  const taskWorkflowDefinition: TaskWorkflowDefinition = {
    columns: boardConfig.columns,
    columnOrder: boardConfig.columnOrder,
    completionMode: effectiveCompletionMode ?? 'manual',
  };

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!canToggleTaskCompletionForDefinition(taskWorkflowDefinition)) {
      return;
    }

    const displayedCompleted = isTaskCompletedForDefinition(task, taskWorkflowDefinition);
    void updateKanbanTask(task.id, widgetId, { completed: !displayedCompleted });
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

  const handleChangeWorkflowSource = (workflowId: string) => {
    if (!workflowId) {
      commitConfig((prevConfig) => ({
        ...prevConfig,
        workflowId: null,
      }));
      return;
    }

    const selectedWorkflow = reusableWorkflows.find((workflow) => workflow.id === workflowId);
    if (!selectedWorkflow) {
      return;
    }

    commitConfig((prevConfig) => buildKanbanConfigFromWorkflow(selectedWorkflow, prevConfig));
  };

  const handleOpenWorkflowBuilder = async () => {
    const preferredWorkflowId = boardConfig.workflowId ?? reusableWorkflows[0]?.id ?? null;
    let targetWidgetId = workflowBuilderWidget?.id ?? null;

    if (!targetWidgetId) {
      const createdWidget = await addWidget('workflow_builder');
      targetWidgetId = createdWidget?.id ?? null;
    }

    if (!targetWidgetId) {
      return;
    }

    updateWidgetConfig(targetWidgetId, {
      selectedWorkflowId: preferredWorkflowId,
    });
    setFocusedWidgetId(targetWidgetId);
    await bringWidgetToFront(targetWidgetId);
  };

  const handleToggleTaskTypeFilter = (taskTypeId: string) => {
    commitConfig((prevConfig) => ({
      ...prevConfig,
      taskTypeIds: prevConfig.taskTypeIds.includes(taskTypeId)
        ? prevConfig.taskTypeIds.filter((value) => value !== taskTypeId)
        : [...prevConfig.taskTypeIds, taskTypeId],
    }));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;

    if (activeData?.type === 'column' && activeData.columnId && overData?.type === 'column' && overData.columnId) {
      if (isReusableWorkflowLinked) {
        return;
      }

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
  if (renderSettings) {
    return (
      <div className="space-y-4">
        <div className="relative z-20">
          <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Workflow source
          </p>
          <DropdownSelect
            menuTitle="Workflow Source"
            items={workflowSourceItems}
            selectedId={boardConfig.workflowId ?? ''}
            onSelect={handleChangeWorkflowSource}
          />
        </div>
        {isReusableWorkflowLinked ? (
          <div
            className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
            style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
          >
            Completion for shared workflows is derived from workflow states.
            {effectiveCompletionMode === 'workflow_terminal'
              ? ' Tasks become completed when they enter a done state.'
              : ' This workflow has no done state yet, so completion stays manual.'}
          </div>
        ) : (
          <div className="max-w-[17rem]">
            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Completion
            </p>
            <DropdownSelect
              menuTitle="Completion Mode"
              items={COMPLETION_MODE_ITEMS}
              selectedId={effectiveCompletionMode ?? 'manual'}
              onSelect={handleChangeCompletionMode}
            />
          </div>
        )}
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          {isReusableWorkflowLinked
            ? 'This board mirrors a reusable workflow. Column structure is read-only here and stays aligned with the shared workflow.'
            : 'This board uses its own implicit workflow. You can edit columns directly on the board.'}
        </div>
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          {boardTaskTypes.length > 0
            ? `This board is scoped to ${boardTaskTypes.length} task type${boardTaskTypes.length === 1 ? '' : 's'}. New tasks inherit the first selected type so they stay visible here.`
            : 'This board shows every task in the workflow, regardless of task type.'}
        </div>
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          {effectiveCompletionMode === 'workflow_terminal'
            ? 'The check becomes read-only and a task is considered completed when it is in a done column.'
            : 'The check works as a Trello-style manual shortcut and does not depend on the workflow.'}
        </div>
        {workspaceTaskTypes.length > 0 ? (
          <div className="space-y-3 rounded-[1.5rem] border p-4" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                  Visible task types
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Leave empty to show every task in this workflow.
                </p>
              </div>
              <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                {kanbanTasks.length} tasks
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {workspaceTaskTypes.map((taskType) => {
                const active = selectedBoardTaskTypeIds.includes(taskType.id);
                return (
                  <button
                    key={taskType.id}
                    type="button"
                    onClick={() => handleToggleTaskTypeFilter(taskType.id)}
                    className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                    style={{
                      borderColor: active ? `${taskType.color}cc` : `${taskType.color}55`,
                      background: active ? `${taskType.color}22` : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {taskType.icon.slice(0, 2)} {taskType.name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        <div
          className="rounded-[1.5rem] border p-4"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Workflow editor
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Edit reusable workflows and task types in the dedicated widget instead of from the board.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleOpenWorkflowBuilder()}
              className="rounded-xl border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition"
              style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
            >
              {workflowBuilderWidget ? 'Open Builder' : 'Create Builder'}
            </button>
          </div>
          {workflowBuilderTargetId ? (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              {boardConfig.workflowId
                ? 'The button opens the shared workflow editor focused on this board workflow.'
                : 'The button opens the shared workflow editor so you can create or choose reusable workflows for this workspace.'}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
          style={{
            borderColor: isReusableWorkflowLinked ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)' : 'rgba(255,255,255,0.14)',
            background: isReusableWorkflowLinked ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)' : 'rgba(255,255,255,0.04)',
            color: 'var(--text-primary)',
          }}
        >
          {isReusableWorkflowLinked ? 'Shared workflow' : 'Local workflow'}
        </span>
        {boardTaskTypes.map((taskType) => (
          <span
            key={taskType.id}
            className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
            style={{
              borderColor: `${taskType.color}99`,
              background: `${taskType.color}22`,
              color: 'var(--text-primary)',
            }}
          >
            {taskType.icon.slice(0, 2)} {taskType.name}
          </span>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        <KanbanBoard
          columns={orderedColumns}
          tasksByColumn={tasksByColumn}
          taskTypesById={taskTypesById}
          isLoading={isBoardDataLoading}
          onCreateColumn={handleCreateColumn}
          onRenameColumn={handleRenameColumn}
          onUpdateColumnColor={handleUpdateColumnColor}
          onDeleteColumn={handleDeleteColumn}
          onCreateTask={handleCreateTask}
          onUpdateTask={handleUpdateTask}
          canEditColumns={!isReusableWorkflowLinked}
          onToggleTaskComplete={handleToggleTaskComplete}
          isTaskCompleted={(task) => isTaskCompletedForDefinition(task, taskWorkflowDefinition)}
          canToggleTaskComplete={() => canToggleTaskCompletionForDefinition(taskWorkflowDefinition)}
          onDeleteTask={handleDeleteTask}
          onOpenTaskDetails={(task) => openTaskDetails(task.id)}
          onDragEnd={handleDragEnd}
        />
      </div>
    </div>
  );
};
