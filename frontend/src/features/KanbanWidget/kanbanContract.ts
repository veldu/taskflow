import type { KanbanColumn, KanbanTaskTag, KanbanWidgetConfig } from '../../types/widget';

const DEFAULT_COLUMN_TITLES = ['To Do', 'In Progress', 'Done'] as const;
const DEFAULT_TAG_COLOR = '#38bdf8';
const DEFAULT_COLUMN_TITLE = 'Nueva columna';
const DEFAULT_COLUMN_COLOR = '#94a3b8';
const DEFAULT_COLUMN_KIND: KanbanColumn['kind'] = 'pending';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const getWorkflowBinding = (rawConfig: Record<string, unknown>): KanbanWidgetConfig['workflowBinding'] => {
  if (rawConfig.workflowBinding === 'shared') {
    return 'shared';
  }
  if (rawConfig.workflowBinding === 'local') {
    return 'local';
  }
  return typeof rawConfig.workflowId === 'string' && rawConfig.workflowId.trim() ? 'shared' : 'local';
};

const getDefaultColumnColor = (index: number): string => {
  if (index === 0) {
    return '#64748b';
  }
  if (index === 1) {
    return '#0ea5e9';
  }
  if (index === 2) {
    return '#22c55e';
  }
  return DEFAULT_COLUMN_COLOR;
};

const getDefaultColumnKind = (index: number): KanbanColumn['kind'] => {
  if (index === 0) {
    return 'pending';
  }
  if (index === 1) {
    return 'active';
  }
  if (index === 2) {
    return 'done';
  }
  return DEFAULT_COLUMN_KIND;
};

const createColumn = (title: string, index: number): KanbanColumn => ({
  id: crypto.randomUUID(),
  title,
  color: getDefaultColumnColor(index),
  kind: getDefaultColumnKind(index),
});

export const createDefaultKanbanBoardConfig = (): KanbanWidgetConfig => {
  const columns = DEFAULT_COLUMN_TITLES.map((title, index) => createColumn(title, index));

  return {
    version: 6,
    workflowId: null,
    workflowBinding: 'local',
    completionMode: 'manual',
    taskTypeIds: [],
    columnOrder: columns.map((column) => column.id),
    columns: Object.fromEntries(columns.map((column) => [column.id, column])),
    tagCatalog: [],
  };
};

export const normalizeKanbanTagCatalog = (rawCatalog: unknown): KanbanTaskTag[] => {
  if (!Array.isArray(rawCatalog)) {
    return [];
  }

  const normalizedTags: KanbanTaskTag[] = [];
  const seenLabels = new Set<string>();

  for (const rawTag of rawCatalog) {
    if (!isRecord(rawTag)) {
      continue;
    }

    const label = typeof rawTag.label === 'string' ? rawTag.label.trim() : '';
    if (!label) {
      continue;
    }

    const lowered = label.toLowerCase();
    if (seenLabels.has(lowered)) {
      continue;
    }

    seenLabels.add(lowered);
    normalizedTags.push({
      id: typeof rawTag.id === 'string' && rawTag.id ? rawTag.id : crypto.randomUUID(),
      label,
      color: typeof rawTag.color === 'string' && rawTag.color.trim() ? rawTag.color : DEFAULT_TAG_COLOR,
    });
  }

  return normalizedTags;
};

const normalizeColumn = (columnId: string, value: unknown): KanbanColumn | null => {
  if (!isRecord(value)) {
    return null;
  }

  return {
    id: columnId,
    title: typeof value.title === 'string' && value.title.trim() ? value.title : DEFAULT_COLUMN_TITLE,
    color: typeof value.color === 'string' && value.color.trim() ? value.color : DEFAULT_COLUMN_COLOR,
    kind: value.kind === 'pending' || value.kind === 'active' || value.kind === 'done' || value.kind === 'cancelled'
      ? value.kind
      : DEFAULT_COLUMN_KIND,
  };
};

export const normalizeKanbanBoardConfig = (rawConfig: unknown): KanbanWidgetConfig => {
  if (!isRecord(rawConfig)) {
    return createDefaultKanbanBoardConfig();
  }

  const rawColumns = isRecord(rawConfig.columns) ? rawConfig.columns : {};
  const columns = Object.fromEntries(
    Object.entries(rawColumns)
      .map(([columnId, value]) => [columnId, normalizeColumn(columnId, value)] as const)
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
    return createDefaultKanbanBoardConfig();
  }

  return {
    version: 6,
    workflowId: typeof rawConfig.workflowId === 'string' && rawConfig.workflowId.trim() ? rawConfig.workflowId : null,
    workflowBinding: getWorkflowBinding(rawConfig),
    completionMode: rawConfig.completionMode === 'workflow_terminal' ? 'workflow_terminal' : 'manual',
    taskTypeIds: Array.isArray(rawConfig.taskTypeIds)
      ? rawConfig.taskTypeIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : [],
    columnOrder: orderedColumnIds,
    columns,
    tagCatalog: normalizeKanbanTagCatalog(rawConfig.tagCatalog),
  };
};
