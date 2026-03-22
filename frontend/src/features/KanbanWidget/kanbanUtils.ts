import type { KanbanColumn, KanbanTaskEntity, KanbanWidgetConfig } from '../../types/widget';
import {
  createDefaultKanbanBoardConfig,
  normalizeKanbanBoardConfig,
} from './kanbanContract';

export const createDefaultKanbanConfig = createDefaultKanbanBoardConfig;
export const normalizeKanbanConfig = normalizeKanbanBoardConfig;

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
