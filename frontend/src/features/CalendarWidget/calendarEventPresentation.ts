import { createElement, type ReactNode } from 'react';
import { BellRing, Briefcase, Coffee, MapPinned } from 'lucide-react';
import type { EventEntity } from '../../types/temporal';
import type { DropdownSelectItem } from '../../components/ui/DropdownSelect';

export const EVENT_TYPE_OPTIONS = [
  { id: 'meeting', label: 'Meeting', color: '#60a5fa', status: 'confirmed', icon: Briefcase },
  { id: 'focus', label: 'Focus', color: '#a78bfa', status: 'confirmed', icon: BellRing },
  { id: 'personal', label: 'Personal', color: '#34d399', status: 'confirmed', icon: Coffee },
  { id: 'travel', label: 'Travel', color: '#f59e0b', status: 'confirmed', icon: MapPinned },
] as const;

export const resolveEventTypeId = (event: EventEntity | null): string => {
  if (!event) {
    return 'meeting';
  }

  const normalizedColor = event.color?.toLowerCase() ?? '';
  const match = EVENT_TYPE_OPTIONS.find((option) => option.color.toLowerCase() === normalizedColor);
  return match?.id ?? 'meeting';
};

export const getEventTypeConfig = (event: EventEntity | null) =>
  EVENT_TYPE_OPTIONS.find((option) => option.id === resolveEventTypeId(event)) ?? EVENT_TYPE_OPTIONS[0];

export const getEventTypeDropdownOptions = (): DropdownSelectItem[] => (
  EVENT_TYPE_OPTIONS.map((option) => ({
    id: option.id,
    label: option.label,
    color: option.color,
    icon: createElement(option.icon, { size: 14 }),
  }))
);

export const getEventTypeIcon = (event: EventEntity | null, size = 14): ReactNode => {
  const config = getEventTypeConfig(event);
  return createElement(config.icon, { size });
};
