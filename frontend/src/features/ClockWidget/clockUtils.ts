import type { ClockWidgetConfig, PomodoroPhase } from '../../types/widget';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizePositiveNumber = (value: unknown, fallback: number, minimum = 0): number => {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(minimum, value);
};

const normalizeRemainingMs = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : null;

const normalizeDateString = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const normalizePomodoroPhase = (value: unknown): PomodoroPhase =>
  value === 'break' ? 'break' : 'focus';

export const createDefaultClockConfig = (): ClockWidgetConfig => ({
  version: 1,
  mode: 'current_time',
  countdownDurationMs: 5 * 60 * 1000,
  countdownTargetAt: null,
  countdownRunning: false,
  countdownRemainingMs: null,
  stopwatchElapsedMs: 0,
  stopwatchStartedAt: null,
  stopwatchRunning: false,
  pomodoroFocusMinutes: 25,
  pomodoroBreakMinutes: 5,
  pomodoroPhase: 'focus',
  pomodoroTargetAt: null,
  pomodoroRunning: false,
  pomodoroRemainingMs: null,
  pomodoroCompletedCycles: 0,
});

export const normalizeClockConfig = (rawConfig: unknown): ClockWidgetConfig => {
  if (!isRecord(rawConfig)) {
    return createDefaultClockConfig();
  }

  const defaults = createDefaultClockConfig();
  const countdownDurationMs = normalizePositiveNumber(rawConfig.countdownDurationMs, defaults.countdownDurationMs);

  return {
    version: 1,
    mode: rawConfig.mode === 'countdown' || rawConfig.mode === 'stopwatch' || rawConfig.mode === 'pomodoro'
      ? rawConfig.mode
      : 'current_time',
    // Earlier versions overwrote the duration with ~0 when a countdown finished.
    countdownDurationMs: countdownDurationMs > 1000 ? countdownDurationMs : defaults.countdownDurationMs,
    countdownTargetAt: normalizeDateString(rawConfig.countdownTargetAt),
    countdownRunning: Boolean(rawConfig.countdownRunning),
    countdownRemainingMs: normalizeRemainingMs(rawConfig.countdownRemainingMs),
    stopwatchElapsedMs: normalizePositiveNumber(rawConfig.stopwatchElapsedMs, 0, 0),
    stopwatchStartedAt: normalizeDateString(rawConfig.stopwatchStartedAt),
    stopwatchRunning: Boolean(rawConfig.stopwatchRunning),
    pomodoroFocusMinutes: normalizePositiveNumber(rawConfig.pomodoroFocusMinutes, defaults.pomodoroFocusMinutes, 1),
    pomodoroBreakMinutes: normalizePositiveNumber(rawConfig.pomodoroBreakMinutes, defaults.pomodoroBreakMinutes, 1),
    pomodoroPhase: normalizePomodoroPhase(rawConfig.pomodoroPhase),
    pomodoroTargetAt: normalizeDateString(rawConfig.pomodoroTargetAt),
    pomodoroRunning: Boolean(rawConfig.pomodoroRunning),
    pomodoroRemainingMs: normalizeRemainingMs(rawConfig.pomodoroRemainingMs),
    pomodoroCompletedCycles: normalizePositiveNumber(rawConfig.pomodoroCompletedCycles, 0, 0),
  };
};

export const formatClockTime = (date: Date, timeZone?: string): string =>
  new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone,
  }).format(date);

export const formatClockDate = (date: Date, timeZone?: string): string =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(date);

export const formatClockTimeZoneLabel = (date: Date, timeZone?: string): string => {
  if (!timeZone) {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  }

  try {
    const formatter = new Intl.DateTimeFormat(undefined, {
      timeZone,
      timeZoneName: 'short',
    });
    const zonePart = formatter.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value;
    return zonePart || timeZone;
  } catch {
    return timeZone;
  }
};

export const formatDuration = (durationMs: number): string => {
  const safeMs = Math.max(0, durationMs);
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
  }

  return [minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
};

export const getCountdownRemainingMs = (config: ClockWidgetConfig, nowMs: number): number => {
  if (!config.countdownRunning || !config.countdownTargetAt) {
    return config.countdownRemainingMs ?? config.countdownDurationMs;
  }

  return Math.max(0, new Date(config.countdownTargetAt).getTime() - nowMs);
};

export const getStopwatchElapsedMs = (config: ClockWidgetConfig, nowMs: number): number => {
  if (!config.stopwatchRunning || !config.stopwatchStartedAt) {
    return config.stopwatchElapsedMs;
  }

  return config.stopwatchElapsedMs + Math.max(0, nowMs - new Date(config.stopwatchStartedAt).getTime());
};

export const getPomodoroPhaseDurationMs = (config: ClockWidgetConfig, phase = config.pomodoroPhase): number =>
  (phase === 'focus' ? config.pomodoroFocusMinutes : config.pomodoroBreakMinutes) * 60 * 1000;

export const getPomodoroRemainingMs = (config: ClockWidgetConfig, nowMs: number): number => {
  if (!config.pomodoroRunning || !config.pomodoroTargetAt) {
    return config.pomodoroRemainingMs ?? getPomodoroPhaseDurationMs(config);
  }

  return Math.max(0, new Date(config.pomodoroTargetAt).getTime() - nowMs);
};
