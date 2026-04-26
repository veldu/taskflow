import type { TrackerWidgetConfig } from '../../types/widget';
import { formatMillisecondsAsClockDuration } from '../../lib/taskTime';

export const createDefaultTrackerConfig = (): TrackerWidgetConfig => ({
  version: 1,
  selectedTaskId: null,
});

export const normalizeTrackerConfig = (rawConfig: unknown): TrackerWidgetConfig => {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return createDefaultTrackerConfig();
  }

  const config = rawConfig as Record<string, unknown>;
  const focusNote = typeof config.focusNote === 'string' && config.focusNote.trim()
    ? config.focusNote.trim()
    : undefined;
  const selectedTaskId = typeof config.selectedTaskId === 'string' && config.selectedTaskId.trim()
    ? config.selectedTaskId.trim()
    : null;

  return {
    version: 1,
    selectedTaskId,
    ...(focusNote ? { focusNote } : {}),
  };
};

export const formatTrackerDuration = (totalMs: number): string => {
  return formatMillisecondsAsClockDuration(totalMs);
};
