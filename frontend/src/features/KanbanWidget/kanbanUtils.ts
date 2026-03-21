import type { KanbanColumn, KanbanTaskEntity, KanbanWidgetConfig } from '../../types/widget';

const DEFAULT_COLUMN_TITLES = ['To Do', 'In Progress'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const createColumn = (title: string): KanbanColumn => ({
  id: crypto.randomUUID(),
  title,
});

export const createDefaultKanbanConfig = (): KanbanWidgetConfig => {
  const columns = DEFAULT_COLUMN_TITLES.map(createColumn);

  return {
    version: 2,
    columnOrder: columns.map((column) => column.id),
    columns: Object.fromEntries(columns.map((column) => [column.id, column])),
    tagCatalog: [],
  };
};

const normalizeColumn = (columnId: string, value: unknown): KanbanColumn | null => {
  if (!isRecord(value)) {
    return null;
  }

  return {
    id: columnId,
    title: typeof value.title === 'string' && value.title.trim() ? value.title : 'New Column',
  };
};

export const normalizeKanbanConfig = (rawConfig: unknown): KanbanWidgetConfig => {
  if (!isRecord(rawConfig)) {
    return createDefaultKanbanConfig();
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
    return createDefaultKanbanConfig();
  }

  const tagCatalog = normalizeKanbanTagCatalog(rawConfig.tagCatalog);

  return {
    version: 2,
    columnOrder: orderedColumnIds,
    columns,
    tagCatalog,
  };
};

export const normalizeKanbanTagCatalog = (rawCatalog: unknown): KanbanWidgetConfig['tagCatalog'] => {
  if (!Array.isArray(rawCatalog)) {
    return [];
  }

  const normalizedTags: KanbanWidgetConfig['tagCatalog'] = [];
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
      color: typeof rawTag.color === 'string' && rawTag.color.trim() ? rawTag.color : '#38bdf8',
    });
  }

  return normalizedTags;
};

export const mergeKanbanTags = (
  baseTags: KanbanWidgetConfig['tagCatalog'],
  extraTags: KanbanWidgetConfig['tagCatalog'],
): KanbanWidgetConfig['tagCatalog'] => {
  const mergedTags = [...baseTags];
  const indexByLabel = new Map(mergedTags.map((tag, index) => [tag.label.toLowerCase(), index]));

  for (const tag of extraTags) {
    const normalizedLabel = tag.label.trim().toLowerCase();
    if (!normalizedLabel) {
      continue;
    }

    const existingIndex = indexByLabel.get(normalizedLabel);
    if (existingIndex === undefined) {
      indexByLabel.set(normalizedLabel, mergedTags.length);
      mergedTags.push(tag);
      continue;
    }

    mergedTags[existingIndex] = {
      ...mergedTags[existingIndex],
      color: tag.color,
    };
  }

  return mergedTags;
};

export const getTagTextColor = (color: string): string => {
  const normalized = color.trim().replace('#', '');
  const hex = normalized.length === 3
    ? normalized.split('').map((char) => `${char}${char}`).join('')
    : normalized;

  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return '#ffffff';
  }

  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * red) + (0.587 * green) + (0.114 * blue);

  return luminance > 186 ? '#111827' : '#ffffff';
};

export const getOrderedKanbanColumns = (config: KanbanWidgetConfig): KanbanColumn[] =>
  config.columnOrder
    .map((columnId) => config.columns[columnId])
    .filter((column): column is KanbanColumn => column !== undefined);

export const groupTasksByColumn = (
  columns: KanbanColumn[],
  tasks: KanbanTaskEntity[],
): Record<string, KanbanTaskEntity[]> => {
  const grouped = Object.fromEntries(columns.map((column) => [column.id, [] as KanbanTaskEntity[]]));

  for (const task of tasks) {
    if (!grouped[task.column_id]) {
      grouped[task.column_id] = [];
    }
    grouped[task.column_id].push(task);
  }

  for (const columnTasks of Object.values(grouped)) {
    columnTasks.sort((left, right) => {
      if (left.position !== right.position) {
        return left.position - right.position;
      }
      return left.created_at.localeCompare(right.created_at);
    });
  }

  return grouped;
};
