import type { CalendarWidgetConfig } from '../../types/widget';
import type { CalendarViewOption } from './calendarTypes';

export const VIEW_OPTIONS: CalendarViewOption[] = [
  { id: 'day', label: 'Day', shortLabel: '1D' },
  { id: 'three_day', label: '3 Days', shortLabel: '3D' },
  { id: 'week', label: 'Week', shortLabel: 'Week' },
  { id: 'month', label: 'Month', shortLabel: 'Month' },
];

export const LAYER_LABELS: Record<CalendarWidgetConfig['visibleLayers'][number], string> = {
  events: 'Events',
  deadlines: 'Deadlines',
  planned: 'Planned',
  tracked: 'Tracked',
};

export const HOUR_HEIGHT = 52;
export const MINUTES_STEP = 15;
export const MIN_ITEM_MINUTES = 15;
export const TIMELINE_GUTTER_WIDTH = 70;
export const DAY_HEADER_HEIGHT = 96;
export const ALL_DAY_LANE_HEIGHT = 72;
export const HOURS = Array.from({ length: 24 }, (_, index) => index);
