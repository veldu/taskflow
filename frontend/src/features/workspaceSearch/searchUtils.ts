import { CalendarDays, CheckSquare2, Layers } from 'lucide-react';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import type { InternalReferenceChipPayload, WorkspaceEntitySearchResult } from '../../types/internalReference';
import type { EventEntity, InitiativeEntity } from '../../types/temporal';
import type { TaskEntity, WidgetInstance } from '../../types/widget';

export const normalizeSearchValue = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const formatWidgetTypeLabel = (widget: WidgetInstance) => {
  const catalogEntry = WIDGET_CATALOG.find((entry) => entry.type === widget.type);
  if (catalogEntry?.title) {
    return catalogEntry.title;
  }

  return widget.type
    .split('_')
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
};

export const getWidgetIcon = (widgetType: string) =>
  WIDGET_CATALOG.find((entry) => entry.type === widgetType)?.icon ?? WIDGET_CATALOG[0].icon;

const createReference = (
  workspaceId: string,
  targetKind: InternalReferenceChipPayload['targetKind'],
  targetId: string,
  labelSnapshot: string,
  typeSnapshot: string,
  widgetTypeSnapshot?: string | null,
): InternalReferenceChipPayload => ({
  targetKind,
  targetId,
  workspaceId,
  labelSnapshot,
  typeSnapshot,
  widgetTypeSnapshot: widgetTypeSnapshot ?? null,
});

export const scoreWidgetMatch = (
  widget: WidgetInstance,
  query: string,
  workspaceId: string,
): WorkspaceEntitySearchResult | null => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return null;
  }

  const normalizedName = normalizeSearchValue(widget.name);
  const typeLabel = formatWidgetTypeLabel(widget);
  const normalizedType = normalizeSearchValue(typeLabel);

  let score = 0;

  if (normalizedName.startsWith(normalizedQuery)) {
    score += 120;
  } else if (normalizedName.includes(normalizedQuery)) {
    score += 80;
  }

  if (normalizedType.startsWith(normalizedQuery)) {
    score += 70;
  } else if (normalizedType.includes(normalizedQuery)) {
    score += 45;
  }

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    if (normalizedName.includes(token)) {
      score += 18;
    }
    if (normalizedType.includes(token)) {
      score += 10;
    }
  }

  if (score <= 0) {
    return null;
  }

  return {
    id: widget.id,
    kind: 'widget',
    primaryLabel: widget.name,
    secondaryLabel: typeLabel,
    score,
    icon: getWidgetIcon(widget.type),
    widget,
    reference: createReference(workspaceId, 'widget', widget.id, widget.name, typeLabel, widget.type),
  };
};

export const scoreTaskMatch = (
  task: TaskEntity,
  query: string,
  workspaceId: string,
): WorkspaceEntitySearchResult | null => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return null;
  }

  const normalizedTitle = normalizeSearchValue(task.title);
  if (!normalizedTitle) {
    return null;
  }

  let score = 0;

  if (normalizedTitle.startsWith(normalizedQuery)) {
    score += 140;
  } else if (normalizedTitle.includes(normalizedQuery)) {
    score += 95;
  }

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    if (normalizedTitle.includes(token)) {
      score += 20;
    }
  }

  if (score <= 0) {
    return null;
  }

  return {
    id: task.id,
    kind: 'task',
    primaryLabel: task.title,
    secondaryLabel: 'Task',
    score,
    icon: CheckSquare2,
    task,
    reference: createReference(workspaceId, 'task', task.id, task.title, 'Task'),
  };
};

export const scoreEpicMatch = (
  epic: InitiativeEntity,
  query: string,
  workspaceId: string,
): WorkspaceEntitySearchResult | null => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return null;
  }

  const normalizedTitle = normalizeSearchValue(epic.title);
  if (!normalizedTitle) {
    return null;
  }

  let score = 0;

  if (normalizedTitle.startsWith(normalizedQuery)) {
    score += 135;
  } else if (normalizedTitle.includes(normalizedQuery)) {
    score += 90;
  }

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    if (normalizedTitle.includes(token)) {
      score += 18;
    }
  }

  if (score <= 0) {
    return null;
  }

  return {
    id: epic.id,
    kind: 'epic',
    primaryLabel: epic.title,
    secondaryLabel: 'Epic',
    score,
    icon: Layers,
    epic,
    reference: createReference(workspaceId, 'epic', epic.id, epic.title, 'Epic'),
  };
};

export const scoreEventMatch = (
  event: EventEntity,
  query: string,
  workspaceId: string,
): WorkspaceEntitySearchResult | null => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return null;
  }

  const normalizedTitle = normalizeSearchValue(event.title);
  if (!normalizedTitle) {
    return null;
  }

  let score = 0;

  if (normalizedTitle.startsWith(normalizedQuery)) {
    score += 130;
  } else if (normalizedTitle.includes(normalizedQuery)) {
    score += 88;
  }

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    if (normalizedTitle.includes(token)) {
      score += 18;
    }
  }

  if (score <= 0) {
    return null;
  }

  return {
    id: event.id,
    kind: 'event',
    primaryLabel: event.title,
    secondaryLabel: 'Event',
    score,
    icon: CalendarDays,
    event,
    reference: createReference(workspaceId, 'event', event.id, event.title, 'Event'),
  };
};

export const getWorkspaceEntitySearchResults = ({
  workspaceId,
  widgets,
  tasks,
  epics,
  events,
  query,
  limit = 8,
}: {
  workspaceId: string;
  widgets: WidgetInstance[];
  tasks: TaskEntity[];
  epics: InitiativeEntity[];
  events: EventEntity[];
  query: string;
  limit?: number;
}): WorkspaceEntitySearchResult[] => {
  const widgetResults = widgets
    .map((widget) => scoreWidgetMatch(widget, query, workspaceId))
    .filter((result): result is WorkspaceEntitySearchResult => result !== null);
  const taskResults = tasks
    .map((task) => scoreTaskMatch(task, query, workspaceId))
    .filter((result): result is WorkspaceEntitySearchResult => result !== null);
  const epicResults = epics
    .map((epic) => scoreEpicMatch(epic, query, workspaceId))
    .filter((result): result is WorkspaceEntitySearchResult => result !== null);
  const eventResults = events
    .map((event) => scoreEventMatch(event, query, workspaceId))
    .filter((result): result is WorkspaceEntitySearchResult => result !== null);

  return [...widgetResults, ...taskResults, ...epicResults, ...eventResults]
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      const leftMinimized = left.kind === 'widget' && left.widget.layout?.minimized ? 1 : 0;
      const rightMinimized = right.kind === 'widget' && right.widget.layout?.minimized ? 1 : 0;
      if (leftMinimized !== rightMinimized) {
        return leftMinimized - rightMinimized;
      }

      if (left.kind !== right.kind) {
        return left.kind.localeCompare(right.kind);
      }

      return left.primaryLabel.localeCompare(right.primaryLabel);
    })
    .slice(0, limit);
};
