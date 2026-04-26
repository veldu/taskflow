import type { InitiativeEntity } from '../../types/temporal';

export const DEFAULT_EPIC_COLOR = '#38bdf8';

export const EPIC_STATUS_OPTIONS: Array<{
  id: InitiativeEntity['status'];
  label: string;
  description: string;
}> = [
  {
    id: 'active',
    label: 'Active',
    description: 'In motion and currently driving work.',
  },
  {
    id: 'on_hold',
    label: 'On hold',
    description: 'Tracked, but intentionally paused.',
  },
  {
    id: 'completed',
    label: 'Completed',
    description: 'Finished and no longer active.',
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    description: 'Stopped and no longer planned.',
  },
];

export const getEpicColor = (color: string | null | undefined): string =>
  color?.trim() || DEFAULT_EPIC_COLOR;

export const getEpicProgress = (completedCount: number, totalCount: number): number =>
  totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

export const formatEpicProgress = (completedCount: number, totalCount: number): string =>
  `${completedCount}/${totalCount} tasks complete`;
