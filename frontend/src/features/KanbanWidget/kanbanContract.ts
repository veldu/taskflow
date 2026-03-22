import type { KanbanColumn, KanbanTaskTag, KanbanWidgetConfig } from '../../types/widget';

const DEFAULT_COLUMN_TITLES = ['To Do', 'In Progress'] as const;
const DEFAULT_TAG_COLOR = '#38bdf8';
const DEFAULT_COLUMN_TITLE = 'Nueva columna';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const createColumn = (title: string): KanbanColumn => ({
  id: crypto.randomUUID(),
  title,
});

export const createDefaultKanbanBoardConfig = (): KanbanWidgetConfig => {
  const columns = DEFAULT_COLUMN_TITLES.map(createColumn);

  return {
    version: 2,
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
    version: 2,
    columnOrder: orderedColumnIds,
    columns,
    tagCatalog: normalizeKanbanTagCatalog(rawConfig.tagCatalog),
  };
};
