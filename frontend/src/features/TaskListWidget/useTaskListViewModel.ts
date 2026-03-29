import { useEffect, useMemo, useState } from 'react';
import type { TaskListWidgetConfig, WidgetInstance, KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { applyTaskFilters, searchTasks, sortTasks } from '../tasks/taskFilterUtils';
import { canToggleTaskCompletion, isTaskCompleted } from '../tasks/taskWorkflowUtils';
import {
  type ActiveTaskListChip,
  type CreateDestinationOption,
  type CreateWorkflowContext,
  type StateOption,
  type StateTypeOption,
  type TagOption,
  type TaskTypeOption,
  type WorkflowOption,
  COMPLETION_FILTER_LABELS,
  DATE_FILTER_LABELS,
  DEFAULT_TASK_FILTERS,
  STATE_TYPE_LABELS,
  countActiveTaskFilters,
  getBoardWorkflowId,
  getSimpleTasksWorkflowId,
  hasActiveTaskFilters,
  isSimpleKanbanBoard,
  normalizeTaskListConfig,
  toggleArrayValue,
} from './taskListUtils';

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
const EMPTY_WIDGETS: WidgetInstance[] = [];

const STATE_TYPE_ORDER: StateTypeOption['id'][] = ['pending', 'active', 'done', 'cancelled'];

const getStatesFromImplicitBoard = (board: WidgetInstance): StateOption[] => {
  const rawConfig = board.config;
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return [];
  }

  const config = rawConfig as Record<string, unknown>;
  const rawColumns = config.columns;
  const rawColumnOrder = config.columnOrder;
  if (!rawColumns || typeof rawColumns !== 'object' || Array.isArray(rawColumns) || !Array.isArray(rawColumnOrder)) {
    return [];
  }

  const columns = rawColumns as Record<string, unknown>;
  return rawColumnOrder
    .map((columnId) => {
      if (typeof columnId !== 'string' || !columnId) {
        return null;
      }

      const column = columns[columnId];
      if (!column || typeof column !== 'object' || Array.isArray(column)) {
        return null;
      }

      const normalizedColumn = column as Record<string, unknown>;
      const title = typeof normalizedColumn.title === 'string' && normalizedColumn.title.trim()
        ? normalizedColumn.title
        : 'State';
      const color = typeof normalizedColumn.color === 'string' && normalizedColumn.color.trim()
        ? normalizedColumn.color
        : '#94a3b8';

      return {
        id: columnId,
        label: title,
        color,
      } satisfies StateOption;
    })
    .filter((state): state is StateOption => state !== null);
};

const filterTasksByWorkspaceFocus = (
  tasks: KanbanTaskEntity[],
  focusFilter: ReturnType<typeof useWorkspaceUIStore.getState>['taskFocusFilter'],
): KanbanTaskEntity[] => {
  if (!focusFilter) {
    return tasks;
  }

  if (focusFilter.type === 'workflow') {
    return tasks.filter((task) => task.workflow_id === focusFilter.value);
  }

  if (focusFilter.type === 'state') {
    return tasks.filter((task) => task.current_state_id === focusFilter.value);
  }

  return tasks.filter((task) => task.tags.some((tag) => tag.id === focusFilter.value));
};

type UseTaskListViewModelParams = {
  config?: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
};

export const useTaskListViewModel = ({ config, onConfigChange }: UseTaskListViewModelParams) => {
  const taskListConfig = useMemo(() => normalizeTaskListConfig(config), [config]);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceWidgets = useWorkspaceStore((state) => {
    if (!activeWorkspaceId) {
      return EMPTY_WIDGETS;
    }

    return state.workspaces.find((workspace) => workspace.id === activeWorkspaceId)?.widgets ?? EMPTY_WIDGETS;
  });

  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const taskSearchQuery = useWorkspaceUIStore((state) => state.taskSearchQuery);
  const taskFocusFilter = useWorkspaceUIStore((state) => state.taskFocusFilter);
  const setTaskSearchQuery = useWorkspaceUIStore((state) => state.setTaskSearchQuery);
  const setTaskFocusFilter = useWorkspaceUIStore((state) => state.setTaskFocusFilter);
  const clearTaskFocus = useWorkspaceUIStore((state) => state.clearTaskFocus);

  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const taskTypesLoading = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const taskTypesLoaded = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workflowsLoading = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const workflowsLoaded = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const createTask = useTaskStore((state) => state.createTask);
  const updateTask = useTaskStore((state) => state.updateTask);

  const workspaceTasks = activeWorkspaceId ? (tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS;
  const [createTitle, setCreateTitle] = useState('');
  const [selectedCreateTaskTypeId, setSelectedCreateTaskTypeId] = useState('');
  const [selectedCreateWorkflowId, setSelectedCreateWorkflowId] = useState('');

  const isWorkspaceDataLoading = Boolean(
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

  const updateConfig = (patch: Partial<TaskListWidgetConfig>) => {
    onConfigChange({
      ...taskListConfig,
      ...patch,
    });
  };

  const updateFilters = (patch: Partial<TaskListWidgetConfig['filters']>) => {
    updateConfig({
      filters: {
        ...taskListConfig.filters,
        ...patch,
      },
    });
  };

  const kanbanBoards = useMemo(
    () => workspaceWidgets.filter((item) => item.type === 'kanban'),
    [workspaceWidgets],
  );

  const simpleBoardOptions = useMemo<WorkflowOption[]>(
    () => kanbanBoards
      .filter((board) => isSimpleKanbanBoard(board))
      .map((board) => ({
        id: board.id,
        label: board.name,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [kanbanBoards],
  );

  const workflowOptions = useMemo<WorkflowOption[]>(() => {
    const boardNameByWorkflowId = new Map<string, string>();
    kanbanBoards.forEach((board) => {
      boardNameByWorkflowId.set(getBoardWorkflowId(board), board.name);
    });
    const workflowNameById = new Map(workspaceWorkflows.map((workflow) => [workflow.id, workflow.name]));

    return Array.from(new Set(workspaceTasks.map((task) => task.workflow_id)))
      .map((workflowId) => ({
        id: workflowId,
        label: workflowNameById.get(workflowId) ?? boardNameByWorkflowId.get(workflowId) ?? `Workflow ${workflowId.slice(0, 8)}`,
      }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [kanbanBoards, workspaceTasks, workspaceWorkflows]);

  const workflowLabelById = useMemo(
    () => new Map(workflowOptions.map((workflow) => [workflow.id, workflow.label])),
    [workflowOptions],
  );

  const reusableWorkflowOptions = useMemo<WorkflowOption[]>(
    () => workspaceWorkflows
      .filter((workflow) => workflow.mode === 'reusable')
      .map((workflow) => ({
        id: workflow.id,
        label: workflow.name,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [workspaceWorkflows],
  );

  const createDestinationOptions = useMemo<CreateDestinationOption[]>(
    () => [
      ...simpleBoardOptions.map((board) => ({
        id: board.id,
        label: board.label,
        group: 'simple_board' as const,
      })),
      ...reusableWorkflowOptions.map((workflow) => ({
        id: workflow.id,
        label: workflow.label,
        group: 'workflow' as const,
      })),
    ],
    [reusableWorkflowOptions, simpleBoardOptions],
  );

  const simpleBoardIds = useMemo(
    () => new Set(simpleBoardOptions.map((board) => board.id)),
    [simpleBoardOptions],
  );

  const taskTypeOptions = useMemo<TaskTypeOption[]>(
    () => workspaceTaskTypes
      .map((taskType) => ({
        id: taskType.id,
        label: taskType.name,
        color: taskType.color,
        icon: taskType.icon,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [workspaceTaskTypes],
  );

  const taskTypeById = useMemo(
    () => new Map(workspaceTaskTypes.map((taskType) => [taskType.id, taskType])),
    [workspaceTaskTypes],
  );

  const taskTypeLabelById = useMemo(
    () => new Map(taskTypeOptions.map((taskType) => [taskType.id, taskType.label])),
    [taskTypeOptions],
  );

  const stateTypeOptions = useMemo<StateTypeOption[]>(
    () => STATE_TYPE_ORDER.map((stateType) => ({
      id: stateType,
      label: STATE_TYPE_LABELS[stateType],
    })),
    [],
  );

  const filteredCreateTaskTypeId = taskListConfig.filters.taskTypeIds.length === 1 ? taskListConfig.filters.taskTypeIds[0] : '';
  const effectiveCreateTaskTypeId = selectedCreateTaskTypeId || filteredCreateTaskTypeId;
  const effectiveCreateTaskType = useMemo(
    () => workspaceTaskTypes.find((taskType) => taskType.id === effectiveCreateTaskTypeId) ?? null,
    [effectiveCreateTaskTypeId, workspaceTaskTypes],
  );

  const defaultCreateWorkflowId = effectiveCreateTaskType?.default_workflow_id ?? null;
  const focusedWorkflowId = taskFocusFilter?.type === 'workflow' ? taskFocusFilter.value : null;
  const filteredWorkflowId = taskListConfig.filters.workflowIds.length === 1 ? taskListConfig.filters.workflowIds[0] : null;
  const defaultSimpleBoardId = simpleBoardOptions.length === 1 ? simpleBoardOptions[0].id : null;
  const simpleWorkspaceWorkflow = activeWorkspaceId
    ? reusableWorkflowOptions.find((workflow) => workflow.id === getSimpleTasksWorkflowId(activeWorkspaceId)) ?? null
    : null;

  const createWorkflowContext = useMemo<CreateWorkflowContext | null>(() => {
    let workflowId = '';
    let source: CreateWorkflowContext['source'] | null = null;

    if (selectedCreateWorkflowId) {
      workflowId = selectedCreateWorkflowId;
      source = simpleBoardIds.has(selectedCreateWorkflowId) ? 'manual_board' : 'manual_workflow';
    } else if (defaultCreateWorkflowId) {
      workflowId = defaultCreateWorkflowId;
      source = 'task_type';
    } else if (filteredWorkflowId) {
      workflowId = filteredWorkflowId;
      source = 'filter';
    } else if (focusedWorkflowId) {
      workflowId = focusedWorkflowId;
      source = 'focus';
    } else if (defaultSimpleBoardId) {
      workflowId = defaultSimpleBoardId;
      source = 'default_board';
    } else if (simpleWorkspaceWorkflow) {
      workflowId = simpleWorkspaceWorkflow.id;
      source = 'default_simple_workspace';
    }

    if (!workflowId || !source) {
      return null;
    }

    const label = createDestinationOptions.find((workflow) => workflow.id === workflowId)?.label
      ?? workflowLabelById.get(workflowId)
      ?? `Workflow ${workflowId.slice(0, 8)}`;

    return {
      id: workflowId,
      label,
      source,
    };
  }, [
    createDestinationOptions,
    defaultCreateWorkflowId,
    defaultSimpleBoardId,
    filteredWorkflowId,
    focusedWorkflowId,
    simpleBoardIds,
    simpleWorkspaceWorkflow,
    selectedCreateWorkflowId,
    workflowLabelById,
  ]);

  const tasksForFacetOptions = useMemo(
    () => workspaceTasks.filter((task) => {
      if (taskListConfig.filters.workflowIds.length > 0 && !taskListConfig.filters.workflowIds.includes(task.workflow_id)) {
        return false;
      }

      if (taskListConfig.filters.taskTypeIds.length > 0 && (!task.task_type_id || !taskListConfig.filters.taskTypeIds.includes(task.task_type_id))) {
        return false;
      }

      return true;
    }),
    [taskListConfig.filters.taskTypeIds, taskListConfig.filters.workflowIds, workspaceTasks],
  );

  const selectedWorkflowId = taskListConfig.filters.workflowIds.length === 1
    ? taskListConfig.filters.workflowIds[0]
    : null;

  const exactStateOptions = useMemo<StateOption[]>(() => {
    if (!selectedWorkflowId) {
      return [];
    }

    const reusableWorkflow = workspaceWorkflows.find((workflow) => workflow.id === selectedWorkflowId) ?? null;
    if (reusableWorkflow) {
      return [...reusableWorkflow.states]
        .sort((left, right) => left.position - right.position)
        .map((state) => ({
          id: state.id,
          label: state.name,
          color: state.color,
        }));
    }

    const implicitBoard = kanbanBoards.find((board) => getBoardWorkflowId(board) === selectedWorkflowId) ?? null;
    if (implicitBoard) {
      return getStatesFromImplicitBoard(implicitBoard);
    }

    const stateMap = new Map<string, StateOption>();
    workspaceTasks
      .filter((task) => task.workflow_id === selectedWorkflowId)
      .forEach((task) => {
        const state = task.workflow.columns[task.current_state_id] ?? task.workflow.columns[task.column_id];
        if (!state || stateMap.has(task.current_state_id)) {
          return;
        }

        stateMap.set(task.current_state_id, {
          id: task.current_state_id,
          label: state.title,
          color: state.color,
        });
      });

    return Array.from(stateMap.values()).sort((left, right) => left.label.localeCompare(right.label));
  }, [kanbanBoards, selectedWorkflowId, workspaceTasks, workspaceWorkflows]);

  const stateLabelById = useMemo(
    () => {
      const labelById = new Map<string, string>();
      workspaceTasks.forEach((task) => {
        const state = task.workflow.columns[task.current_state_id] ?? task.workflow.columns[task.column_id];
        if (!state || labelById.has(task.current_state_id)) {
          return;
        }

        labelById.set(task.current_state_id, state.title);
      });
      return labelById;
    },
    [workspaceTasks],
  );

  const tagOptions = useMemo<TagOption[]>(() => {
    const tagMap = new Map<string, TagOption>();
    tasksForFacetOptions.forEach((task) => {
      task.tags.forEach((tag) => {
        if (!tagMap.has(tag.id)) {
          tagMap.set(tag.id, tag);
        }
      });
    });

    return Array.from(tagMap.values()).sort((left, right) => left.label.localeCompare(right.label));
  }, [tasksForFacetOptions]);

  const tagLabelById = useMemo(
    () => new Map(tagOptions.map((tag) => [tag.id, tag.label])),
    [tagOptions],
  );

  useEffect(() => {
    if (!taskListConfig.filters.stateId) {
      return;
    }

    if (taskListConfig.filters.workflowIds.length !== 1) {
      updateFilters({ stateId: null });
      return;
    }

    if (!exactStateOptions.some((state) => state.id === taskListConfig.filters.stateId)) {
      updateFilters({ stateId: null });
    }
  }, [exactStateOptions, taskListConfig.filters.stateId, taskListConfig.filters.workflowIds]);

  const filteredTasks = useMemo(() => {
    const widgetFilteredTasks = applyTaskFilters(workspaceTasks, taskListConfig.filters);
    const workspaceFocusedTasks = filterTasksByWorkspaceFocus(widgetFilteredTasks, taskFocusFilter);
    return sortTasks(
      searchTasks(workspaceFocusedTasks, taskSearchQuery),
      taskListConfig.sort,
    );
  }, [taskFocusFilter, taskListConfig.filters, taskListConfig.sort, taskSearchQuery, workspaceTasks]);

  const hasActiveWorkspaceFocus = Boolean(taskSearchQuery.trim() || taskFocusFilter);
  const hasAnyActiveFilters = hasActiveWorkspaceFocus || hasActiveTaskFilters(taskListConfig.filters);
  const activeWidgetFilterCount = countActiveTaskFilters(taskListConfig.filters);

  const activeFilterChips = useMemo<ActiveTaskListChip[]>(() => {
    const chips: ActiveTaskListChip[] = [];

    if (taskSearchQuery.trim()) {
      chips.push({
        key: `search-${taskSearchQuery.trim().toLowerCase()}`,
        label: `Search: ${taskSearchQuery.trim()}`,
        tone: 'search',
        onRemove: () => setTaskSearchQuery(''),
      });
    }

    if (taskFocusFilter) {
      chips.push({
        key: `focus-${taskFocusFilter.type}-${taskFocusFilter.value}`,
        label: `Focus: ${taskFocusFilter.label}`,
        tone: 'focus',
        onRemove: () => setTaskFocusFilter(null),
      });
    }

    taskListConfig.filters.workflowIds.forEach((workflowId) => {
      chips.push({
        key: `workflow-${workflowId}`,
        label: workflowLabelById.get(workflowId) ?? `Workflow ${workflowId.slice(0, 8)}`,
        tone: 'filter',
        onRemove: () => updateFilters({
          workflowIds: taskListConfig.filters.workflowIds.filter((value) => value !== workflowId),
        }),
      });
    });

    taskListConfig.filters.taskTypeIds.forEach((taskTypeId) => {
      chips.push({
        key: `task-type-${taskTypeId}`,
        label: taskTypeLabelById.get(taskTypeId) ?? 'Task type',
        tone: 'filter',
        onRemove: () => updateFilters({
          taskTypeIds: taskListConfig.filters.taskTypeIds.filter((value) => value !== taskTypeId),
        }),
      });
    });

    taskListConfig.filters.stateTypes.forEach((stateType) => {
      chips.push({
        key: `state-type-${stateType}`,
        label: STATE_TYPE_LABELS[stateType],
        tone: 'filter',
        onRemove: () => updateFilters({
          stateTypes: taskListConfig.filters.stateTypes.filter((value) => value !== stateType),
        }),
      });
    });

    if (taskListConfig.filters.stateId) {
      chips.push({
        key: `state-${taskListConfig.filters.stateId}`,
        label: stateLabelById.get(taskListConfig.filters.stateId) ?? 'Exact state',
        tone: 'filter',
        onRemove: () => updateFilters({
          stateId: null,
        }),
      });
    }

    taskListConfig.filters.tagIds.forEach((tagId) => {
      chips.push({
        key: `tag-${tagId}`,
        label: tagLabelById.get(tagId) ?? 'Tag',
        tone: 'filter',
        onRemove: () => updateFilters({
          tagIds: taskListConfig.filters.tagIds.filter((value) => value !== tagId),
        }),
      });
    });

    if (taskListConfig.filters.completion !== DEFAULT_TASK_FILTERS.completion) {
      chips.push({
        key: `completion-${taskListConfig.filters.completion}`,
        label: COMPLETION_FILTER_LABELS[taskListConfig.filters.completion],
        tone: 'filter',
        onRemove: () => updateFilters({ completion: DEFAULT_TASK_FILTERS.completion }),
      });
    }

    if (taskListConfig.filters.date !== DEFAULT_TASK_FILTERS.date) {
      chips.push({
        key: `date-${taskListConfig.filters.date}`,
        label: DATE_FILTER_LABELS[taskListConfig.filters.date],
        tone: 'filter',
        onRemove: () => updateFilters({ date: DEFAULT_TASK_FILTERS.date }),
      });
    }

    return chips;
  }, [
    setTaskSearchQuery,
    setTaskFocusFilter,
    stateLabelById,
    tagLabelById,
    taskFocusFilter,
    taskListConfig.filters,
    taskSearchQuery,
    taskTypeLabelById,
    workflowLabelById,
  ]);

  const clearWidgetFilters = () => {
    updateFilters(DEFAULT_TASK_FILTERS);
  };

  const clearAllFilters = () => {
    clearTaskFocus();
    clearWidgetFilters();
  };

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!activeWorkspaceId || !canToggleTaskCompletion(task)) {
      return;
    }

    const displayedCompleted = isTaskCompleted(task);
    void updateTask(activeWorkspaceId, task.id, { completed: !displayedCompleted });
  };

  const handleCreateTask = async () => {
    if (!activeWorkspaceId || !createTitle.trim() || !createWorkflowContext) {
      return;
    }

    try {
      const createdTask = await createTask(activeWorkspaceId, {
        title: createTitle.trim(),
        workflow_id: createWorkflowContext.id,
        task_type_id: effectiveCreateTaskTypeId || null,
      });
      setCreateTitle('');
      openTaskDetails(createdTask.id);
    } catch (error) {
      console.error('Error creating global task', error);
    }
  };

  return {
    activeWorkspaceId,
    activeFilterChips,
    activeWidgetFilterCount,
    clearAllFilters,
    clearWidgetFilters,
    createDestinationOptions,
    createTitle,
    createWorkflowContext,
    filteredCreateTaskTypeId,
    effectiveCreateTaskTypeId,
    filteredTasks,
    handleCreateTask,
    handleToggleTaskComplete,
    hasAnyActiveFilters,
    isWorkspaceDataLoading,
    openTaskDetails,
    setCreateTitle,
    setSelectedCreateTaskTypeId,
    setSelectedCreateWorkflowId,
    selectedCreateTaskTypeId,
    selectedCreateWorkflowId,
    setTaskFocusFilter,
    setTaskSearchQuery,
    exactStateOptions,
    selectedWorkflowId,
    stateTypeOptions,
    tagOptions,
    taskFocusFilter,
    taskListConfig,
    taskSearchQuery,
    taskTypeById,
    taskTypeOptions,
    updateConfig,
    updateFilters,
    workflowLabelById,
    workflowOptions,
    workspaceTaskTypes,
    canCreateTask: Boolean(activeWorkspaceId && createTitle.trim() && createWorkflowContext),
    toggleWorkflowFilter: (workflowId: string) => updateFilters({
      workflowIds: toggleArrayValue(taskListConfig.filters.workflowIds, workflowId),
    }),
    toggleTaskTypeFilter: (taskTypeId: string) => updateFilters({
      taskTypeIds: toggleArrayValue(taskListConfig.filters.taskTypeIds, taskTypeId),
    }),
    toggleStateTypeFilter: (stateType: StateTypeOption['id']) => updateFilters({
      stateTypes: toggleArrayValue(taskListConfig.filters.stateTypes, stateType),
    }),
    setExactStateFilter: (stateId: string | null) => updateFilters({
      stateId,
    }),
    toggleTagFilter: (tagId: string) => updateFilters({
      tagIds: toggleArrayValue(taskListConfig.filters.tagIds, tagId),
    }),
  };
};
