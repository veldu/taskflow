import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { KanbanTaskEntity, KanbanWidgetConfig } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import { KanbanBoard } from './KanbanBoard';
import { buildKanbanTaskPreviewLayout, type KanbanTaskDragState } from './kanbanDragPreview';
import { isKanbanTaskTransitionAllowed } from './kanbanTransitionRules';
import { getOrderedKanbanColumns, groupTasksByColumn, mergeKanbanTags, normalizeKanbanConfig } from './kanbanUtils';
import {
  canToggleTaskCompletionForDefinition,
  isTaskCompletedForDefinition,
} from '../tasks/taskWorkflowUtils';
import { buildKanbanConfigFromWorkflow } from '../workflows/workflowPresentation';
import {
  getBoardWorkflowDefinition,
  getResolvedBoardWorkflowId,
  selectTasksForBoard,
} from '../workflows/workflowDefinition';
import { useKanbanStore } from '../../store/useKanbanStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useWorkspaceOverlayScale } from '../workspace/useWorkspaceOverlay';

interface KanbanWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: KanbanWidgetConfig) => void;
  renderSettings?: boolean;
  getViewportCenter?: () => { x: number; y: number } | null;
}

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
const TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD = 84;
const TASK_DRAG_AUTO_SCROLL_MAX_SPEED = 28;

const getReusableWorkflowCompletionMode = (
  workflow: WorkflowEntity | null,
): KanbanWidgetConfig['completionMode'] =>
  workflow?.states.some((state) => state.category === 'done') ? 'workflow_terminal' : 'manual';

const hasSameLinkedWorkflowProjection = (
  currentConfig: KanbanWidgetConfig,
  nextConfig: KanbanWidgetConfig,
): boolean => {
  if (currentConfig.workflowId !== nextConfig.workflowId) {
    return false;
  }

  if (currentConfig.columnOrder.length !== nextConfig.columnOrder.length) {
    return false;
  }

  for (let index = 0; index < currentConfig.columnOrder.length; index += 1) {
    if (currentConfig.columnOrder[index] !== nextConfig.columnOrder[index]) {
      return false;
    }
  }

  const currentColumnIds = Object.keys(currentConfig.columns);
  const nextColumnIds = Object.keys(nextConfig.columns);
  if (currentColumnIds.length !== nextColumnIds.length) {
    return false;
  }

  for (const columnId of nextColumnIds) {
    const currentColumn = currentConfig.columns[columnId];
    const nextColumn = nextConfig.columns[columnId];
    if (!currentColumn || !nextColumn) {
      return false;
    }
    if (
      currentColumn.title !== nextColumn.title
      || currentColumn.color !== nextColumn.color
      || currentColumn.kind !== nextColumn.kind
    ) {
      return false;
    }
  }

  return true;
};

type KanbanTaskInteractionState = KanbanTaskDragState & {
  pointerId: number;
  currentClientX: number;
  currentClientY: number;
  pointerOffsetX: number;
  pointerOffsetY: number;
  cardWidth: number;
  cardHeight: number;
};

export const KanbanWidget: React.FC<KanbanWidgetProps> = ({
  widgetId,
  config,
  onConfigChange,
  renderSettings = false,
  getViewportCenter,
}) => {
  const [boardConfig, setBoardConfig] = useState<KanbanWidgetConfig>(() => normalizeKanbanConfig(config));
  const [taskDragState, setTaskDragState] = useState<KanbanTaskInteractionState | null>(null);
  const [taskDragGhostStyle, setTaskDragGhostStyle] = useState<React.CSSProperties | null>(null);
  const boardConfigRef = useRef(boardConfig);
  const taskDragStateRef = useRef<KanbanTaskInteractionState | null>(null);
  const boardScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const taskAutoScrollFrameRef = useRef<number | null>(null);
  const taskAutoScrollLastFrameRef = useRef<number | null>(null);
  const taskAutoScrollExactRef = useRef<number | null>(null);
  const stepTaskAutoScrollRef = useRef<(timestamp: number) => void>(() => undefined);
  const workspaceScale = useWorkspaceOverlayScale();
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
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);
  const showFeedbackPill = useWorkspaceUIStore((state) => state.showFeedbackPill);
  const clearFeedbackPill = useWorkspaceUIStore((state) => state.clearFeedbackPill);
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
  const kanbanTasks = useMemo(
    () => selectTasksForBoard(workspaceTasks, boardWorkflowId, selectedBoardTaskTypeIds),
    [boardWorkflowId, selectedBoardTaskTypeIds, workspaceTasks],
  );
  const workflowSourceItems = useMemo<DropdownSelectItem[]>(() => ([
    {
      id: '',
      label: 'Simple board',
      description: 'Edit columns freely in this board without linking a reusable workflow.',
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
    [selectedBoardTaskTypeIds, taskTypesById],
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

  const commitConfig = useCallback((updater: (prevConfig: KanbanWidgetConfig) => KanbanWidgetConfig) => {
    const prevConfig = boardConfigRef.current;
    const nextConfig = updater(prevConfig);
    if (nextConfig === prevConfig) {
      return;
    }
    boardConfigRef.current = nextConfig;
    setBoardConfig(nextConfig);
    onConfigChange(nextConfig);
  }, [onConfigChange]);

  useEffect(() => {
    setBoardConfig(normalizeKanbanConfig(config));
  }, [config]);

  useEffect(() => {
    boardConfigRef.current = boardConfig;
  }, [boardConfig]);

  useEffect(() => {
    taskDragStateRef.current = taskDragState;
  }, [taskDragState]);

  useEffect(() => {
    if (!taskDragState) {
      return;
    }

    const activeTaskStillVisible = kanbanTasks.some((task) => task.id === taskDragState.activeTaskId);
    if (!activeTaskStillVisible) {
      taskDragStateRef.current = null;
      setTaskDragState(null);
      setTaskDragGhostStyle(null);
    }
  }, [kanbanTasks, taskDragState]);

  useEffect(() => {
    if (!selectedReusableWorkflow) {
      return;
    }

    const syncedConfig = buildKanbanConfigFromWorkflow(selectedReusableWorkflow, boardConfigRef.current);
    if (hasSameLinkedWorkflowProjection(boardConfigRef.current, syncedConfig)) {
      return;
    }

    commitConfig(() => syncedConfig);
  }, [commitConfig, selectedReusableWorkflow]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void loadWorkspaceTasks(activeWorkspaceId);
    void loadWorkspaceTaskTypes(activeWorkspaceId);
    void loadWorkspaceWorkflows(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceTaskTypes, loadWorkspaceTasks, loadWorkspaceWorkflows]);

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
  }, [boardConfig.tagCatalog, commitConfig, kanbanTasks]);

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

  const taskWorkflowDefinition = useMemo(
    () => getBoardWorkflowDefinition(widgetId, {
      ...boardConfig,
      completionMode: effectiveCompletionMode ?? 'manual',
    }, selectedReusableWorkflow),
    [boardConfig, effectiveCompletionMode, selectedReusableWorkflow, widgetId],
  );
  const orderedColumns = useMemo(
    () => getOrderedKanbanColumns({
      ...boardConfig,
      columns: taskWorkflowDefinition.columns,
      columnOrder: taskWorkflowDefinition.columnOrder,
    }),
    [boardConfig, taskWorkflowDefinition.columns, taskWorkflowDefinition.columnOrder],
  );
  const tasksByColumn = useMemo(
    () => groupTasksByColumn(orderedColumns, kanbanTasks),
    [kanbanTasks, orderedColumns],
  );
  const {
    previewTasksByColumn,
    placeholderColumnId,
    placeholderIndex,
  } = useMemo(
    () => buildKanbanTaskPreviewLayout(tasksByColumn, taskDragState),
    [taskDragState, tasksByColumn],
  );
  const isTaskDragTargetInvalid = useMemo(() => {
    if (!taskDragState) {
      return false;
    }

    return !isKanbanTaskTransitionAllowed(taskDragState.activeTask, taskDragState.targetColumnId);
  }, [taskDragState]);

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!canToggleTaskCompletionForDefinition(taskWorkflowDefinition)) {
      return;
    }

    const displayedCompleted = isTaskCompletedForDefinition(task, taskWorkflowDefinition);
    void updateKanbanTask(task.id, widgetId, { completed: !displayedCompleted });
  };

  const handleDeleteTask = (taskId: string) => {
    void deleteKanbanTask(taskId, widgetId);
  };

  const handleChangeWorkflowSource = (workflowId: string | null) => {
    if (!workflowId) {
      commitConfig((prevConfig) => ({
        ...prevConfig,
        workflowId: null,
        completionMode: 'manual',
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
      const createdWidget = await addWidget('workflow_builder', getViewportCenter?.() ?? undefined);
      targetWidgetId = createdWidget?.id ?? null;
    }

    if (!targetWidgetId) {
      return;
    }

    updateWidgetConfig(targetWidgetId, {
      selectedWorkflowId: preferredWorkflowId,
    });
    setFocusedWidgetId(targetWidgetId);
    setViewportTargetWidgetId(targetWidgetId);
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

  const computeDragGhostStyle = useCallback((dragState: KanbanTaskInteractionState): React.CSSProperties | null => {
    const container = boardScrollContainerRef.current;
    if (!container) {
      return null;
    }

    const rect = container.getBoundingClientRect();
    const safeWorkspaceScale = workspaceScale > 0 ? workspaceScale : 1;

    return {
      transform: `translate3d(${((dragState.currentClientX - rect.left) / safeWorkspaceScale) + container.scrollLeft - dragState.pointerOffsetX}px, ${((dragState.currentClientY - rect.top) / safeWorkspaceScale) + container.scrollTop - dragState.pointerOffsetY}px, 0)`,
    };
  }, [workspaceScale]);

  const stopTaskAutoScroll = useCallback(() => {
    if (taskAutoScrollFrameRef.current !== null) {
      window.cancelAnimationFrame(taskAutoScrollFrameRef.current);
      taskAutoScrollFrameRef.current = null;
    }
    taskAutoScrollLastFrameRef.current = null;
    taskAutoScrollExactRef.current = null;
  }, []);

  const getBoardMaxScrollLeft = useCallback(() => {
    const container = boardScrollContainerRef.current;
    if (!container) {
      return 0;
    }

    const nativeMaxScrollLeft = Math.max(container.scrollWidth - container.clientWidth, 0);
    const trackElement = container.querySelector<HTMLElement>('[data-kanban-board-track="true"]');
    if (!trackElement) {
      return nativeMaxScrollLeft;
    }

    const containerRect = container.getBoundingClientRect();
    const trackRect = trackElement.getBoundingClientRect();
    const rightPadding = 32;
    const trackMaxScrollLeft = Math.max(
      (trackRect.right - containerRect.left) + container.scrollLeft + rightPadding - container.clientWidth,
      0,
    );

    return Math.min(trackMaxScrollLeft, nativeMaxScrollLeft);
  }, []);

  const getTaskAutoScrollVelocity = useCallback((clientX: number) => {
    const container = boardScrollContainerRef.current;
    if (!container) {
      return 0;
    }

    const rect = container.getBoundingClientRect();
    const maxScrollLeft = getBoardMaxScrollLeft();

    if (maxScrollLeft <= 0) {
      return 0;
    }

    const distanceToLeft = clientX - rect.left;
    if (distanceToLeft < TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD && container.scrollLeft > 0) {
      const intensity = (TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD - Math.max(distanceToLeft, 0))
        / TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD;
      return -(TASK_DRAG_AUTO_SCROLL_MAX_SPEED * intensity * intensity);
    }

    const distanceToRight = rect.right - clientX;
    if (distanceToRight < TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD && container.scrollLeft < maxScrollLeft) {
      const intensity = (TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD - Math.max(distanceToRight, 0))
        / TASK_DRAG_AUTO_SCROLL_EDGE_THRESHOLD;
      return TASK_DRAG_AUTO_SCROLL_MAX_SPEED * intensity * intensity;
    }

    return 0;
  }, [getBoardMaxScrollLeft]);

  const resolveTaskDragTarget = useCallback((clientX: number, clientY: number, activeTaskId: string) => {
    const container = boardScrollContainerRef.current;
    if (!container) {
      return null;
    }

    const columnElements = Array.from(container.querySelectorAll<HTMLElement>('[data-kanban-column-id]'));
    if (columnElements.length === 0) {
      return null;
    }

    const hoveredColumn = columnElements.find((column) => {
      const rect = column.getBoundingClientRect();
      return clientX >= rect.left && clientX <= rect.right;
    });

    const targetColumn = hoveredColumn ?? columnElements.reduce((closest, column) => {
      const rect = column.getBoundingClientRect();
      const distance = clientX < rect.left
        ? rect.left - clientX
        : clientX > rect.right
          ? clientX - rect.right
          : 0;

      if (!closest || distance < closest.distance) {
        return { element: column, distance };
      }

      return closest;
    }, null as { element: HTMLElement; distance: number } | null)?.element;

    if (!targetColumn) {
      return null;
    }

    const targetColumnId = targetColumn.dataset.kanbanColumnId;
    if (!targetColumnId) {
      return null;
    }

    const taskElements = Array.from(
      targetColumn.querySelectorAll<HTMLElement>('[data-kanban-task-card="true"]'),
    ).filter((taskElement) => taskElement.dataset.kanbanTaskId !== activeTaskId);

    let targetIndex = taskElements.length;
    for (const taskElement of taskElements) {
      const rect = taskElement.getBoundingClientRect();
      const taskIndex = Number(taskElement.dataset.kanbanTaskIndex ?? targetIndex);
      if (clientY < rect.top + (rect.height / 2)) {
        targetIndex = Number.isNaN(taskIndex) ? targetIndex : taskIndex;
        break;
      }
    }

    return { targetColumnId, targetIndex };
  }, []);

  const syncTaskDragInteraction = useCallback((pointerId: number, clientX: number, clientY: number) => {
    const currentDragState = taskDragStateRef.current;
    if (!currentDragState || currentDragState.pointerId !== pointerId) {
      return;
    }

    const target = resolveTaskDragTarget(clientX, clientY, currentDragState.activeTaskId);
    const nextTargetColumnId = target?.targetColumnId ?? currentDragState.targetColumnId;
    const nextTargetIndex = target?.targetIndex ?? currentDragState.targetIndex;
    const nextDragState = (
      currentDragState.currentClientX === clientX
      && currentDragState.currentClientY === clientY
      && currentDragState.targetColumnId === nextTargetColumnId
      && currentDragState.targetIndex === nextTargetIndex
    )
      ? currentDragState
      : {
        ...currentDragState,
        currentClientX: clientX,
        currentClientY: clientY,
        targetColumnId: nextTargetColumnId,
        targetIndex: nextTargetIndex,
      };

    taskDragStateRef.current = nextDragState;
    setTaskDragGhostStyle(computeDragGhostStyle(nextDragState));
    setTaskDragState((current) => (
      current
        && current.pointerId === pointerId
        && current.currentClientX === nextDragState.currentClientX
        && current.currentClientY === nextDragState.currentClientY
        && current.targetColumnId === nextDragState.targetColumnId
        && current.targetIndex === nextDragState.targetIndex
        ? current
        : nextDragState
    ));
  }, [computeDragGhostStyle, resolveTaskDragTarget]);

  const stepTaskAutoScroll = useCallback((timestamp: number) => {
    const currentDragState = taskDragStateRef.current;
    const container = boardScrollContainerRef.current;
    if (!currentDragState || !container) {
      stopTaskAutoScroll();
      return;
    }

    const velocity = getTaskAutoScrollVelocity(currentDragState.currentClientX);
    if (Math.abs(velocity) < 0.01) {
      stopTaskAutoScroll();
      return;
    }

    const previousTimestamp = taskAutoScrollLastFrameRef.current ?? timestamp;
    const deltaMs = Math.min(timestamp - previousTimestamp, 34);
    taskAutoScrollLastFrameRef.current = timestamp;

    const maxScrollLeft = getBoardMaxScrollLeft();

    if (taskAutoScrollExactRef.current === null) {
      taskAutoScrollExactRef.current = container.scrollLeft;
    }

    const nextExactScroll = taskAutoScrollExactRef.current + (velocity * deltaMs / 16);
    const clampedScroll = Math.max(0, Math.min(maxScrollLeft, nextExactScroll));

    taskAutoScrollExactRef.current = clampedScroll;
    container.scrollLeft = clampedScroll;

    syncTaskDragInteraction(
      currentDragState.pointerId,
      currentDragState.currentClientX,
      currentDragState.currentClientY,
    );

    if (
      (velocity < 0 && clampedScroll <= 0) ||
      (velocity > 0 && clampedScroll >= maxScrollLeft)
    ) {
      stopTaskAutoScroll();
      return;
    }

    taskAutoScrollFrameRef.current = window.requestAnimationFrame((nextTimestamp) => {
      stepTaskAutoScrollRef.current(nextTimestamp);
    });
  }, [getBoardMaxScrollLeft, getTaskAutoScrollVelocity, stopTaskAutoScroll, syncTaskDragInteraction]);

  useEffect(() => {
    stepTaskAutoScrollRef.current = stepTaskAutoScroll;
  }, [stepTaskAutoScroll]);

  const ensureTaskAutoScroll = useCallback(() => {
    if (taskAutoScrollFrameRef.current !== null) {
      return;
    }

    taskAutoScrollLastFrameRef.current = null;
    taskAutoScrollFrameRef.current = window.requestAnimationFrame((timestamp) => {
      stepTaskAutoScrollRef.current(timestamp);
    });
  }, []);

  const handleTaskMovePointerDown = useCallback((payload: {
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
  }) => {
    const activeTask = kanbanTasks.find((task) => task.id === payload.taskId);
    if (!activeTask) {
      return;
    }

    clearFeedbackPill();

    const nextDragState: KanbanTaskInteractionState = {
      activeTaskId: payload.taskId,
      activeTask,
      sourceColumnId: payload.columnId,
      sourceIndex: payload.index,
      targetColumnId: payload.columnId,
      targetIndex: payload.index,
      pointerId: payload.pointerId,
      currentClientX: payload.clientX,
      currentClientY: payload.clientY,
      pointerOffsetX: payload.pointerOffsetX,
      pointerOffsetY: payload.pointerOffsetY,
      cardWidth: payload.cardWidth,
      cardHeight: payload.cardHeight,
    };

    taskDragStateRef.current = nextDragState;
    setTaskDragState(nextDragState);
    setTaskDragGhostStyle(computeDragGhostStyle(nextDragState));
  }, [clearFeedbackPill, computeDragGhostStyle, kanbanTasks]);

  const activeTaskDragPointerId = taskDragState?.pointerId ?? null;

  useEffect(() => {
    if (!activeTaskDragPointerId) {
      stopTaskAutoScroll();
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const currentDragState = taskDragStateRef.current;
      if (!currentDragState || event.pointerId !== currentDragState.pointerId) {
        return;
      }

      event.preventDefault();
      syncTaskDragInteraction(event.pointerId, event.clientX, event.clientY);

      if (Math.abs(getTaskAutoScrollVelocity(event.clientX)) >= 0.01) {
        ensureTaskAutoScroll();
      } else {
        stopTaskAutoScroll();
      }
    };

    const finishDrag = (pointerId: number) => {
      const current = taskDragStateRef.current;
      if (!current || pointerId !== current.pointerId) {
        return;
      }

      stopTaskAutoScroll();
      taskDragStateRef.current = null;
      setTaskDragState(null);
      setTaskDragGhostStyle(null);

      if (
        current.sourceColumnId === current.targetColumnId
        && current.sourceIndex === current.targetIndex
      ) {
        return;
      }

      if (!isKanbanTaskTransitionAllowed(current.activeTask, current.targetColumnId)) {
        showFeedbackPill('No puedes mover esta tarea a ese estado porque no existe una transición directa.');
        return;
      }

      void moveKanbanTask(current.activeTaskId, widgetId, current.targetColumnId, current.targetIndex);
    };

    const handlePointerUp = (event: PointerEvent) => {
      finishDrag(event.pointerId);
    };

    const handlePointerCancel = (event: PointerEvent) => {
      const current = taskDragStateRef.current;
      if (current && event.pointerId === current.pointerId) {
        stopTaskAutoScroll();
        taskDragStateRef.current = null;
        setTaskDragState(null);
        setTaskDragGhostStyle(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      stopTaskAutoScroll();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [
    ensureTaskAutoScroll,
    getTaskAutoScrollVelocity,
    moveKanbanTask,
    showFeedbackPill,
    stopTaskAutoScroll,
    syncTaskDragInteraction,
    activeTaskDragPointerId,
    widgetId,
  ]);

  const handleColumnDragEnd = ({ active, over }: DragEndEvent) => {
    const activeData = active.data.current;
    const overData = over?.data.current;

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
  };
  if (renderSettings) {
    return (
      <div className="space-y-4">
        <div className="relative z-20">
          <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Board mode
          </p>
          <DropdownSelect
            menuTitle="Board Mode"
            items={workflowSourceItems}
            selectedId={boardConfig.workflowId ?? ''}
            onSelect={handleChangeWorkflowSource}
          />
        </div>
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Help
          </p>
          <div className="mt-3 space-y-3">
            <p>
              {isReusableWorkflowLinked
                ? 'Shared workflow mode links this board to a reusable workflow. Columns are read-only here and stay synced with that workflow.'
                : 'Simple board mode keeps this board independent. You can create, rename, reorder and edit columns freely here.'}
            </p>
            <p>
              {boardTaskTypes.length > 0
                ? `This board is currently filtered to ${boardTaskTypes.length} task type${boardTaskTypes.length === 1 ? '' : 's'}. New tasks use the first selected type so they remain visible in this board.`
                : 'No task type filter is applied, so this board shows all tasks from its current workflow.'}
            </p>
            <p>
              {isReusableWorkflowLinked
                ? effectiveCompletionMode === 'workflow_terminal'
                  ? 'In this shared workflow, task completion is automatic when a task reaches a Done column.'
                  : 'This shared workflow does not have a Done column yet, so task completion remains manual.'
                : 'In simple board mode, task completion is always manual.'}
            </p>
          </div>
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
                    className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                    style={{
                      borderColor: active ? `${taskType.color}cc` : `${taskType.color}55`,
                      background: active ? `${taskType.color}22` : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <TaskTypeIcon iconId={taskType.icon} size={13} />
                    <span>{taskType.name}</span>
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
          {isReusableWorkflowLinked ? (selectedReusableWorkflow?.name ?? 'Shared workflow') : 'Simple board'}
        </span>
        {boardTaskTypes.map((taskType) => (
          <span
            key={taskType.id}
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
            style={{
              borderColor: `${taskType.color}99`,
              background: `${taskType.color}22`,
              color: 'var(--text-primary)',
            }}
          >
            <TaskTypeIcon iconId={taskType.icon} size={13} />
            <span>{taskType.name}</span>
          </span>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        <KanbanBoard
          columns={orderedColumns}
          tasksByColumn={previewTasksByColumn}
          taskTypesById={taskTypesById}
          isLoading={isBoardDataLoading}
          scrollContainerRef={boardScrollContainerRef}
          onCreateColumn={handleCreateColumn}
          onRenameColumn={handleRenameColumn}
          onUpdateColumnColor={handleUpdateColumnColor}
          onDeleteColumn={handleDeleteColumn}
          onCreateTask={handleCreateTask}
          onMovePointerDown={handleTaskMovePointerDown}
          onUpdateTask={handleUpdateTask}
          canEditColumns={!isReusableWorkflowLinked}
          onToggleTaskComplete={handleToggleTaskComplete}
          isTaskCompleted={(task) => isTaskCompletedForDefinition(task, taskWorkflowDefinition)}
          canToggleTaskComplete={() => canToggleTaskCompletionForDefinition(taskWorkflowDefinition)}
          onDeleteTask={handleDeleteTask}
          onOpenTaskDetails={(task) => openTaskDetails(task.id)}
          activeDragTask={taskDragState?.activeTask ?? null}
          dragGhostStyle={taskDragGhostStyle}
          dragCardWidth={taskDragState?.cardWidth ?? null}
          dragSourceColumnId={taskDragState?.sourceColumnId ?? null}
          dragTargetColumnId={taskDragState?.targetColumnId ?? null}
          isTaskDragTargetInvalid={isTaskDragTargetInvalid}
          placeholderColumnId={placeholderColumnId}
          placeholderIndex={placeholderIndex}
          onColumnDragEnd={handleColumnDragEnd}
        />
      </div>
    </div>
  );
};
