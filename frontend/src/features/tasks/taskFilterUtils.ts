import type { TaskDateFilter, TaskEntity, TaskFilterConfig, TaskSortMode } from '../../types/widget';
import type { TaskWorkflowSources } from '../workflows/workflowDefinition';
import { getWorkflowStateForTask, isTaskCompletedWithSources } from './taskWorkflowUtils';

export const createDefaultTaskFilters = (): TaskFilterConfig => ({
  workflowIds: [],
  taskTypeIds: [],
  initiativeIds: [],
  stateTypes: [],
  stateId: null,
  tagIds: [],
  completion: 'all',
  date: 'all',
});

const normalizeTaskDateKey = (value: string | null): string | null => {
  if (!value) {
    return null;
  }

  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) {
    return null;
  }

  const normalizedDate = new Date(year, month - 1, day);
  if (
    normalizedDate.getFullYear() !== year
    || normalizedDate.getMonth() !== month - 1
    || normalizedDate.getDate() !== day
  ) {
    return null;
  }

  return [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-');
};

const stripHtml = (value: string): string =>
  value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const formatLocalDateKey = (date: Date): string => [
  String(date.getFullYear()).padStart(4, '0'),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
].join('-');

const getTodayBounds = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const endOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - now.getDay() || 7));
  return {
    startKey: formatLocalDateKey(start),
    endKey: formatLocalDateKey(end),
    endOfWeekKey: formatLocalDateKey(endOfWeek),
  };
};

const matchesDateFilter = (task: TaskEntity, dateFilter: TaskDateFilter): boolean => {
  if (dateFilter === 'all') {
    return true;
  }

  const dueDateKey = normalizeTaskDateKey(task.due_date);
  const { startKey, endKey, endOfWeekKey } = getTodayBounds();

  if (dateFilter === 'unscheduled') {
    return dueDateKey === null;
  }

  if (!dueDateKey) {
    return false;
  }

  if (dateFilter === 'overdue') {
    return dueDateKey < startKey;
  }

  if (dateFilter === 'today') {
    return dueDateKey >= startKey && dueDateKey < endKey;
  }

  if (dateFilter === 'this_week') {
    return dueDateKey >= startKey && dueDateKey < endOfWeekKey;
  }

  return true;
};

export const applyTaskFilters = (
  tasks: TaskEntity[],
  filters: TaskFilterConfig,
  workflowSources?: TaskWorkflowSources,
): TaskEntity[] => tasks.filter((task) => {
  if (filters.workflowIds.length > 0 && !filters.workflowIds.includes(task.workflow_id)) {
    return false;
  }

  if (filters.taskTypeIds.length > 0 && (!task.task_type_id || !filters.taskTypeIds.includes(task.task_type_id))) {
    return false;
  }

  if (filters.initiativeIds.length > 0 && (!task.initiative_id || !filters.initiativeIds.includes(task.initiative_id))) {
    return false;
  }

  const currentState = getWorkflowStateForTask(task, workflowSources);

  if (filters.stateTypes.length > 0 && (!currentState || !filters.stateTypes.includes(currentState.kind))) {
    return false;
  }

  if (filters.stateId && task.current_state_id !== filters.stateId) {
    return false;
  }

  if (filters.tagIds.length > 0) {
    const taskTagIds = task.tags.map((tag) => tag.id);
    if (!filters.tagIds.every((tagId) => taskTagIds.includes(tagId))) {
      return false;
    }
  }

  if (filters.completion === 'open' && isTaskCompletedWithSources(task, workflowSources)) {
    return false;
  }

  if (filters.completion === 'completed' && !isTaskCompletedWithSources(task, workflowSources)) {
    return false;
  }

  return matchesDateFilter(task, filters.date);
});

export const searchTasks = (
  tasks: TaskEntity[],
  rawQuery: string,
): TaskEntity[] => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return tasks;
  }

  return tasks.filter((task) => {
    if (task.title.toLowerCase().includes(query)) {
      return true;
    }

    if (stripHtml(task.description).toLowerCase().includes(query)) {
      return true;
    }

    if (task.tags.some((tag) => tag.label.toLowerCase().includes(query))) {
      return true;
    }

    return false;
  });
};

export const sortTasks = (
  tasks: TaskEntity[],
  sort: TaskSortMode,
): TaskEntity[] => {
  const nextTasks = [...tasks];

  if (sort === 'due_date_asc') {
    return nextTasks.sort((left, right) => {
      if (left.due_date && right.due_date && left.due_date !== right.due_date) {
        return left.due_date.localeCompare(right.due_date);
      }
      if (left.due_date && !right.due_date) {
        return -1;
      }
      if (!left.due_date && right.due_date) {
        return 1;
      }
      return right.updated_at.localeCompare(left.updated_at);
    });
  }

  return nextTasks.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
};
