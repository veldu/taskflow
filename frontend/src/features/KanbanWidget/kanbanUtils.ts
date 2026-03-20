import type { KanbanColumn, KanbanTask, KanbanWidgetConfig } from '../../types/widget';

const DEFAULT_COLUMN_TITLES = ['Por hacer', 'En progreso'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const createColumn = (title: string): KanbanColumn => ({
  id: crypto.randomUUID(),
  title,
  taskIds: [],
});

export const createDefaultKanbanConfig = (): KanbanWidgetConfig => {
  const columns = DEFAULT_COLUMN_TITLES.map(createColumn);

  return {
    version: 1,
    columnOrder: columns.map((column) => column.id),
    columns: Object.fromEntries(columns.map((column) => [column.id, column])),
    tasks: {},
  };
};

const normalizeTask = (taskId: string, value: unknown): KanbanTask | null => {
  if (!isRecord(value)) {
    return null;
  }

  return {
    id: taskId,
    content: typeof value.content === 'string' ? value.content : '',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
  };
};

const normalizeColumn = (
  columnId: string,
  value: unknown,
  tasks: Record<string, KanbanTask>,
): KanbanColumn | null => {
  if (!isRecord(value)) {
    return null;
  }

  const rawTaskIds = Array.isArray(value.taskIds) ? value.taskIds : [];

  return {
    id: columnId,
    title: typeof value.title === 'string' && value.title.trim() ? value.title : 'Nueva columna',
    taskIds: rawTaskIds.filter((taskId): taskId is string => typeof taskId === 'string' && !!tasks[taskId]),
  };
};

export const normalizeKanbanConfig = (rawConfig: unknown): KanbanWidgetConfig => {
  if (!isRecord(rawConfig)) {
    return createDefaultKanbanConfig();
  }

  const rawTasks = isRecord(rawConfig.tasks) ? rawConfig.tasks : {};
  const tasks = Object.fromEntries(
    Object.entries(rawTasks)
      .map(([taskId, value]) => [taskId, normalizeTask(taskId, value)] as const)
      .filter((entry): entry is readonly [string, KanbanTask] => entry[1] !== null),
  );

  const rawColumns = isRecord(rawConfig.columns) ? rawConfig.columns : {};
  const columns = Object.fromEntries(
    Object.entries(rawColumns)
      .map(([columnId, value]) => [columnId, normalizeColumn(columnId, value, tasks)] as const)
      .filter((entry): entry is readonly [string, KanbanColumn] => entry[1] !== null),
  );

  const rawOrder = Array.isArray(rawConfig.columnOrder) ? rawConfig.columnOrder : [];
  const orderedColumnIds = rawOrder.filter(
    (columnId): columnId is string => typeof columnId === 'string' && !!columns[columnId],
  );

  for (const columnId of Object.keys(columns)) {
    if (!orderedColumnIds.includes(columnId)) {
      orderedColumnIds.push(columnId);
    }
  }

  if (orderedColumnIds.length === 0) {
    return createDefaultKanbanConfig();
  }

  return {
    version: 1,
    columnOrder: orderedColumnIds,
    columns,
    tasks,
  };
};
