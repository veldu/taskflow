import type { TrackerWidgetConfig } from '../../types/widget';

export const createDefaultTrackerConfig = (): TrackerWidgetConfig => ({
  version: 1,
});

export const normalizeTrackerConfig = (rawConfig: unknown): TrackerWidgetConfig => {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return createDefaultTrackerConfig();
  }

  const config = rawConfig as Record<string, unknown>;
  const focusNote = typeof config.focusNote === 'string' && config.focusNote.trim()
    ? config.focusNote.trim()
    : undefined;

  return {
    version: 1,
    ...(focusNote ? { focusNote } : {}),
  };
};

export const formatTrackerDuration = (totalMs: number): string => {
  const clampedMs = Math.max(0, totalMs);
  const totalSeconds = Math.floor(clampedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};
