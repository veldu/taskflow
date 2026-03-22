import type { ChecklistItem, ChecklistWidgetConfig } from '../../types/widget';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeChecklistItem = (rawItem: unknown): ChecklistItem | null => {
  if (!isRecord(rawItem)) {
    return null;
  }

  const label = typeof rawItem.label === 'string' ? rawItem.label.trim() : '';
  if (!label) {
    return null;
  }

  return {
    id: typeof rawItem.id === 'string' && rawItem.id ? rawItem.id : crypto.randomUUID(),
    label,
    completed: Boolean(rawItem.completed),
  };
};

export const createDefaultChecklistConfig = (): ChecklistWidgetConfig => ({
  version: 1,
  items: [
    { id: crypto.randomUUID(), label: 'Define the goal', completed: false },
    { id: crypto.randomUUID(), label: 'Break it into actionable steps', completed: false },
    { id: crypto.randomUUID(), label: 'Mark progress as you go', completed: true },
  ],
});

export const normalizeChecklistConfig = (rawConfig: unknown): ChecklistWidgetConfig => {
  if (!isRecord(rawConfig)) {
    return createDefaultChecklistConfig();
  }

  const items = Array.isArray(rawConfig.items)
    ? rawConfig.items
      .map(normalizeChecklistItem)
      .filter((item): item is ChecklistItem => item !== null)
    : [];

  return {
    version: 1,
    items,
  };
};

export const reorderChecklistItems = (
  items: ChecklistItem[],
  sourceItemId: string,
  targetIndex: number,
): ChecklistItem[] => {
  const sourceIndex = items.findIndex((item) => item.id === sourceItemId);
  if (sourceIndex === -1) {
    return items;
  }

  const boundedTargetIndex = Math.max(0, Math.min(targetIndex, items.length - 1));
  if (sourceIndex === boundedTargetIndex) {
    return items;
  }

  const nextItems = [...items];
  const [movedItem] = nextItems.splice(sourceIndex, 1);
  nextItems.splice(boundedTargetIndex, 0, movedItem);
  return nextItems;
};
