import { useCallback, useEffect, useMemo } from 'react';
import type { TaskListWidgetConfig, WidgetInstance, KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { InitiativeEntity } from '../../types/temporal';
import type { WorkflowEntity } from '../../types/workflow';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { applyTaskFilters, searchTasks, sortTasks } from '../tasks/taskFilterUtils';
import { canToggleTaskCompletionWithSources, getWorkflowStateForTask, isTaskCompletedWithSources } from '../tasks/taskWorkflowUtils';
import { deriveInitiativePresentations } from '../epics/initiativePresentation';
import { createWorkflowDefinitionsById } from '../workflows/workflowDefinition';
import {
  type ActiveTaskListChip,
  type InitiativeOption,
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
  isSimpleKanbanBoard,
  normalizeTaskListConfig,
  toggleArrayValue,
} from './taskListUtils';

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
const EMPTY_WIDGETS: WidgetInstance[] = [];
const EMPTY_INITIATIVES: InitiativeEntity[] = [];

const STATE_TYPE_ORDER: StateTypeOption['id'][] = ['pending', 'active', 'done', 'cancelled'];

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

  if (focusFilter.type === 'initiative') {
    return tasks.filter((task) => task.initiative_id === focusFilter.value);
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
  const openTaskCreationDraft = useWorkspaceUIStore((state) => state.openTaskCreationDraft);
  const taskSearchQuery = useWorkspaceUIStore((state) => state.taskSearchQuery);
  const taskFocusFilter = useWorkspaceUIStore((state) => state.taskFocusFilter);
  const setTaskSearchQuery = useWorkspaceUIStore((state) => state.setTaskSearchQuery);
  const setTaskFocusFilter = useWorkspaceUIStore((state) => state.setTaskFocusFilter);

  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const workspaceInitiatives = useInitiativeStore((state) => activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES);
  const taskTypesLoading = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const taskTypesLoaded = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workflowsLoading = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const workflowsLoaded = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const updateTask = useTaskStore((state) => state.updateTask);

  const workspaceTasks = activeWorkspaceId ? (tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS;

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

  const updateConfig = useCallback((patch: Partial<TaskListWidgetConfig>) => {
    onConfigChange({
      ...taskListConfig,
      ...patch,
    });
  }, [onConfigChange, taskListConfig]);

  const updateFilters = useCallback((patch: Partial<TaskListWidgetConfig['filters']>) => {
    updateConfig({
      filters: {
        ...taskListConfig.filters,
        ...patch,
      },
    });
  }, [taskListConfig.filters, updateConfig]);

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
  const initiativeById = useMemo(
    () => new Map(workspaceInitiatives.map((i) => [i.id, i])),
    [workspaceInitiatives],
  );

  const presentedInitiatives = useMemo(
    () => deriveInitiativePresentations(workspaceInitiatives, workspaceTasks),
    [workspaceInitiatives, workspaceTasks],
  );
  const workflowDefinitionsById = useMemo(
    () => createWorkflowDefinitionsById(workspaceWorkflows, kanbanBoards),
    [kanbanBoards, workspaceWorkflows],
  );

  const stateTypeOptions = useMemo<StateTypeOption[]>(
    () => STATE_TYPE_ORDER.map((stateType) => ({
      id: stateType,
      label: STATE_TYPE_LABELS[stateType],
    })),
    [],
  );

  const filteredCreateTaskTypeId = taskListConfig.filters.taskTypeIds.length === 1
    ? taskListConfig.filters.taskTypeIds[0]
    : '';
  const focusedWorkflowId = taskFocusFilter?.type === 'workflow' ? taskFocusFilter.value : null;
  const focusedInitiativeId = taskFocusFilter?.type === 'initiative' ? taskFocusFilter.value : null;
  const filteredWorkflowId = taskListConfig.filters.workflowIds.length === 1
    ? taskListConfig.filters.workflowIds[0]
    : null;
  const filteredInitiativeId = taskListConfig.filters.initiativeIds.length === 1
    ? taskListConfig.filters.initiativeIds[0]
    : null;
  const defaultCreateTaskType = filteredCreateTaskTypeId
    ? workspaceTaskTypes.find((taskType) => taskType.id === filteredCreateTaskTypeId) ?? null
    : null;
  const defaultCreateWorkflowId = defaultCreateTaskType?.default_workflow_id ?? null;
  const defaultSimpleBoardId = simpleBoardOptions.length === 1 ? simpleBoardOptions[0].id : null;
  const simpleWorkspaceWorkflowId = activeWorkspaceId
    ? getSimpleTasksWorkflowId(activeWorkspaceId)
    : '';

  const createWorkflowId = defaultCreateWorkflowId
    ?? filteredWorkflowId
    ?? focusedWorkflowId
    ?? defaultSimpleBoardId
    ?? (simpleWorkspaceWorkflowId && workflowDefinitionsById.has(simpleWorkspaceWorkflowId) ? simpleWorkspaceWorkflowId : null);
  const createWorkflowDefinition = createWorkflowId ? workflowDefinitionsById.get(createWorkflowId) ?? null : null;
  const createStateId = createWorkflowDefinition?.columnOrder[0] ?? '';

  const handleOpenCreateTask = useCallback(() => {
    if (!activeWorkspaceId || !createWorkflowId || !createStateId) {
      return;
    }

    openTaskCreationDraft({
      title: '',
      description: '',
      due_date: null,
      tags: [],
      workflow_id: createWorkflowId,
      current_state_id: createStateId,
      task_type_id: filteredCreateTaskTypeId || null,
      initiative_id: filteredInitiativeId ?? focusedInitiativeId ?? null,
      estimate_minutes: null,
    });
  }, [activeWorkspaceId, createStateId, createWorkflowId, filteredCreateTaskTypeId, filteredInitiativeId, focusedInitiativeId, openTaskCreationDraft]);

  const tasksForFacetOptions = useMemo(
    () => workspaceTasks.filter((task) => {
      if (taskListConfig.filters.workflowIds.length > 0 && !taskListConfig.filters.workflowIds.includes(task.workflow_id)) {
        return false;
      }

      if (taskListConfig.filters.taskTypeIds.length > 0 && (!task.task_type_id || !taskListConfig.filters.taskTypeIds.includes(task.task_type_id))) {
        return false;
      }

      if (taskListConfig.filters.initiativeIds.length > 0 && (!task.initiative_id || !taskListConfig.filters.initiativeIds.includes(task.initiative_id))) {
        return false;
      }

      return true;
    }),
    [taskListConfig.filters.initiativeIds, taskListConfig.filters.taskTypeIds, taskListConfig.filters.workflowIds, workspaceTasks],
  );

  const selectedWorkflowId = taskListConfig.filters.workflowIds.length === 1
    ? taskListConfig.filters.workflowIds[0]
    : null;

  const exactStateOptions: StateOption[] = (() => {
    if (!selectedWorkflowId) {
      return [];
    }

    const definition = workflowDefinitionsById.get(selectedWorkflowId);
    if (definition) {
      return definition.columnOrder
        .map((stateId) => {
          const state = definition.columns[stateId];
          if (!state) {
            return null;
          }

          return {
            id: state.id,
            label: state.title,
            color: state.color,
          } satisfies StateOption;
        })
        .filter((state): state is StateOption => state !== null);
    }

    const stateMap = new Map<string, StateOption>();
    workspaceTasks
      .filter((task) => task.workflow_id === selectedWorkflowId)
      .forEach((task) => {
        const state = getWorkflowStateForTask(task, { workflowDefinitionsById });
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
  })();

  const stateLabelById = useMemo(
    () => {
      const labelById = new Map<string, string>();
      workspaceTasks.forEach((task) => {
        const state = getWorkflowStateForTask(task, { workflowDefinitionsById });
        if (!state || labelById.has(task.current_state_id)) {
          return;
        }

        labelById.set(task.current_state_id, state.title);
      });
      return labelById;
    },
    [workflowDefinitionsById, workspaceTasks],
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
  const initiativeOptions = useMemo<InitiativeOption[]>(
    () => presentedInitiatives
      .map((initiative) => ({
        id: initiative.id,
        label: initiative.title,
        color: initiative.color ?? '#38bdf8',
        description: `${initiative.completed_task_count}/${initiative.total_task_count} tasks complete`,
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [presentedInitiatives],
  );
  const initiativeLabelById = useMemo(
    () => new Map(initiativeOptions.map((initiative) => [initiative.id, initiative.label])),
    [initiativeOptions],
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
  }, [exactStateOptions, taskListConfig.filters.stateId, taskListConfig.filters.workflowIds, updateFilters]);

  const filteredTasks = useMemo(() => {
    const widgetFilteredTasks = applyTaskFilters(workspaceTasks, taskListConfig.filters, { workflowDefinitionsById });
    const workspaceFocusedTasks = filterTasksByWorkspaceFocus(widgetFilteredTasks, taskFocusFilter);
    return sortTasks(
      searchTasks(workspaceFocusedTasks, taskSearchQuery),
      taskListConfig.sort,
    );
  }, [taskFocusFilter, taskListConfig.filters, taskListConfig.sort, taskSearchQuery, workflowDefinitionsById, workspaceTasks]);

  const activeWidgetFilterCount = countActiveTaskFilters(taskListConfig.filters);

  const activeFilterChips: ActiveTaskListChip[] = (() => {
    const chips: ActiveTaskListChip[] = [];

    if (taskSearchQuery.trim()) {
      chips.push({
        key: `search-${taskSearchQuery.trim().toLowerCase()}`,
        prefix: 'Search',
        label: taskSearchQuery.trim(),
        tone: 'search',
        onRemove: () => setTaskSearchQuery(''),
      });
    }

    if (taskFocusFilter) {
      chips.push({
        key: `focus-${taskFocusFilter.type}-${taskFocusFilter.value}`,
        prefix: 'Focus',
        label: taskFocusFilter.label,
        tone: 'focus',
        onRemove: () => setTaskFocusFilter(null),
      });
    }

    taskListConfig.filters.workflowIds.forEach((workflowId) => {
      chips.push({
        key: `workflow-${workflowId}`,
        prefix: 'Workflow',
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
        prefix: 'Type',
        label: taskTypeLabelById.get(taskTypeId) ?? 'Task type',
        tone: 'filter',
        onRemove: () => updateFilters({
          taskTypeIds: taskListConfig.filters.taskTypeIds.filter((value) => value !== taskTypeId),
        }),
      });
    });

    taskListConfig.filters.initiativeIds.forEach((initiativeId) => {
      chips.push({
        key: `initiative-${initiativeId}`,
        prefix: 'Epic',
        label: initiativeLabelById.get(initiativeId) ?? 'Epic',
        tone: 'filter',
        onRemove: () => updateFilters({
          initiativeIds: taskListConfig.filters.initiativeIds.filter((value) => value !== initiativeId),
        }),
      });
    });

    taskListConfig.filters.stateTypes.forEach((stateType) => {
      chips.push({
        key: `state-type-${stateType}`,
        prefix: 'State type',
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
        prefix: 'State',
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
        prefix: 'Tag',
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
        prefix: 'Completion',
        label: COMPLETION_FILTER_LABELS[taskListConfig.filters.completion],
        tone: 'filter',
        onRemove: () => updateFilters({ completion: DEFAULT_TASK_FILTERS.completion }),
      });
    }

    if (taskListConfig.filters.date !== DEFAULT_TASK_FILTERS.date) {
      chips.push({
        key: `date-${taskListConfig.filters.date}`,
        prefix: 'Date',
        label: DATE_FILTER_LABELS[taskListConfig.filters.date],
        tone: 'filter',
        onRemove: () => updateFilters({ date: DEFAULT_TASK_FILTERS.date }),
      });
    }

    return chips;
  })();

  const clearWidgetFilters = () => {
    updateFilters(DEFAULT_TASK_FILTERS);
  };

  const handleToggleTaskComplete = (task: KanbanTaskEntity) => {
    if (!activeWorkspaceId || !canToggleTaskCompletionWithSources(task, { workflowDefinitionsById })) {
      return;
    }

    const displayedCompleted = isTaskCompletedWithSources(task, { workflowDefinitionsById });
    void updateTask(activeWorkspaceId, task.id, { completed: !displayedCompleted });
  };

  return {
    activeWorkspaceId,
    activeFilterChips,
    activeWidgetFilterCount,
    canCreateTask: Boolean(activeWorkspaceId && createWorkflowId && createStateId),
    clearWidgetFilters,
    filteredCreateTaskTypeId,
    filteredTasks,
    handleToggleTaskComplete,
    handleOpenCreateTask,
    isWorkspaceDataLoading,
    openTaskDetails,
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
    initiativeById,
    initiativeOptions,
    initiativeLabelById,
    updateConfig,
    updateFilters,
    workflowLabelById,
    workflowDefinitionsById,
    workflowOptions,
    workspaceTaskTypes,
    toggleWorkflowFilter: (workflowId: string) => updateFilters({
      workflowIds: toggleArrayValue(taskListConfig.filters.workflowIds, workflowId),
    }),
    toggleTaskTypeFilter: (taskTypeId: string) => updateFilters({
      taskTypeIds: toggleArrayValue(taskListConfig.filters.taskTypeIds, taskTypeId),
    }),
    toggleInitiativeFilter: (initiativeId: string) => updateFilters({
      initiativeIds: toggleArrayValue(taskListConfig.filters.initiativeIds, initiativeId),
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
