import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { ClockMode, ClockWidgetConfig } from '../../types/widget';
import {
  formatClockDate,
  formatClockTime,
  formatClockTimeZoneLabel,
  formatDuration,
  getCountdownRemainingMs,
  getPomodoroPhaseDurationMs,
  getPomodoroRemainingMs,
  getStopwatchElapsedMs,
  normalizeClockConfig,
} from './clockUtils';
import { useSettingsStore } from '../../store/useSettingsStore';

interface ClockWidgetProps {
  widgetId: string;
  config: unknown;
  widgetWidth?: number;
  widgetHeight?: number;
  onConfigChange: (config: ClockWidgetConfig) => void;
}

const MODE_OPTIONS: Array<{ id: ClockMode; label: string }> = [
  { id: 'current_time', label: 'Clock' },
  { id: 'countdown', label: 'Countdown' },
  { id: 'stopwatch', label: 'Stopwatch' },
  { id: 'pomodoro', label: 'Pomodoro' },
];

const COUNTDOWN_PRESETS = [
  { label: '1m', valueMs: 1 * 60 * 1000 },
  { label: '5m', valueMs: 5 * 60 * 1000 },
  { label: '15m', valueMs: 15 * 60 * 1000 },
  { label: '25m', valueMs: 25 * 60 * 1000 },
];

interface ClockWidgetSettingsProps {
  config: unknown;
  onConfigChange: (config: ClockWidgetConfig) => void;
}

export const ClockWidgetSettings: React.FC<ClockWidgetSettingsProps> = ({
  config,
  onConfigChange,
}) => {
  const clockConfig = useMemo(() => normalizeClockConfig(config), [config]);
  const [countdownDraftMinutes, setCountdownDraftMinutes] = useState(
    Math.round(clockConfig.countdownDurationMs / 60000),
  );

  const updateConfig = (patch: Partial<ClockWidgetConfig>) => {
    onConfigChange({ ...clockConfig, ...patch });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[1.25rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
        <p className="mb-3 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          Countdown
        </p>
        <div className="grid grid-cols-4 gap-2">
          {COUNTDOWN_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setCountdownDraftMinutes(Math.round(preset.valueMs / 60000));
                updateConfig({
                  countdownDurationMs: preset.valueMs,
                  countdownRunning: false,
                  countdownTargetAt: null,
                  countdownRemainingMs: null,
                });
              }}
              className="rounded-xl border px-2 py-2 text-xs font-bold transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
              style={{ borderColor: 'var(--surface-border)' }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mt-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            <span>Duration</span>
            <span>{countdownDraftMinutes} min</span>
          </div>
          <input
            type="range"
            min={1}
            max={60}
            step={1}
            value={countdownDraftMinutes}
            onChange={(event) => {
              setCountdownDraftMinutes(Number(event.target.value));
            }}
            onPointerUp={() => updateConfig({
              countdownDurationMs: countdownDraftMinutes * 60 * 1000,
              countdownRunning: false,
              countdownTargetAt: null,
              countdownRemainingMs: null,
            })}
            onKeyUp={() => updateConfig({
              countdownDurationMs: countdownDraftMinutes * 60 * 1000,
              countdownRunning: false,
              countdownTargetAt: null,
              countdownRemainingMs: null,
            })}
            className="w-full accent-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9)]"
          />
        </div>
      </div>

      <div
        className="grid grid-cols-2 gap-3 rounded-[1.25rem] border p-3"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <div className="col-span-2">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Pomodoro
          </p>
        </div>
        <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
          Focus
          <input
            type="number"
            min={1}
            max={90}
            value={clockConfig.pomodoroFocusMinutes}
            onChange={(event) => updateConfig({
              pomodoroFocusMinutes: Math.max(1, Number(event.target.value) || 1),
              pomodoroRunning: false,
              pomodoroTargetAt: null,
              pomodoroRemainingMs: null,
              pomodoroPhase: 'focus',
            })}
            className="mt-2 w-full rounded-xl border border-[var(--surface-border)] bg-transparent px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none"
          />
        </label>
        <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
          Break
          <input
            type="number"
            min={1}
            max={30}
            value={clockConfig.pomodoroBreakMinutes}
            onChange={(event) => updateConfig({
              pomodoroBreakMinutes: Math.max(1, Number(event.target.value) || 1),
              pomodoroRunning: false,
              pomodoroTargetAt: null,
              pomodoroRemainingMs: null,
              pomodoroPhase: 'focus',
            })}
            className="mt-2 w-full rounded-xl border border-[var(--surface-border)] bg-transparent px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none"
          />
        </label>
      </div>
    </div>
  );
};

export const ClockWidget: React.FC<ClockWidgetProps> = ({
  widgetId,
  config,
  widgetWidth = 360,
  widgetHeight = 360,
  onConfigChange,
}) => {
  void widgetId;

  const clockConfig = useMemo(() => normalizeClockConfig(config), [config]);
  const userTimezone = useSettingsStore((state) => state.settings.profile.timezone);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [measuredSize, setMeasuredSize] = useState(() => ({
    width: widgetWidth,
    height: widgetHeight,
  }));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const rootElement = rootRef.current;
    if (!rootElement) {
      return;
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }

      setMeasuredSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });

    resizeObserver.observe(rootElement);

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    if (clockConfig.mode === 'countdown' && clockConfig.countdownRunning) {
      const remainingMs = getCountdownRemainingMs(clockConfig, nowMs);
      if (remainingMs === 0) {
        onConfigChange({
          ...clockConfig,
          countdownRunning: false,
          countdownTargetAt: null,
          countdownRemainingMs: 0,
        });
      }
    }
  }, [clockConfig, nowMs, onConfigChange]);

  useEffect(() => {
    if (clockConfig.mode === 'pomodoro' && clockConfig.pomodoroRunning) {
      const remainingMs = getPomodoroRemainingMs(clockConfig, nowMs);
      if (remainingMs === 0) {
        const nextPhase = clockConfig.pomodoroPhase === 'focus' ? 'break' : 'focus';
        const completedCycles = clockConfig.pomodoroPhase === 'focus'
          ? clockConfig.pomodoroCompletedCycles + 1
          : clockConfig.pomodoroCompletedCycles;
        const nextDurationMs = getPomodoroPhaseDurationMs(clockConfig, nextPhase);

        onConfigChange({
          ...clockConfig,
          pomodoroPhase: nextPhase,
          pomodoroCompletedCycles: completedCycles,
          pomodoroTargetAt: new Date(nowMs + nextDurationMs).toISOString(),
          pomodoroRemainingMs: null,
          pomodoroRunning: true,
        });
      }
    }
  }, [clockConfig, nowMs, onConfigChange]);

  const updateConfig = (patch: Partial<ClockWidgetConfig>) => {
    onConfigChange({ ...clockConfig, ...patch });
  };

  const currentModeIndex = MODE_OPTIONS.findIndex((mode) => mode.id === clockConfig.mode);
  const currentModeLabel = MODE_OPTIONS[currentModeIndex]?.label ?? 'Clock';

  const cycleMode = () => {
    const nextIndex = (currentModeIndex + 1) % MODE_OPTIONS.length;
    updateConfig({ mode: MODE_OPTIONS[nextIndex].id });
  };

  const nowDate = new Date(nowMs);
  const currentTimeZoneLabel = formatClockTimeZoneLabel(nowDate, userTimezone);
  const countdownRemainingMs = getCountdownRemainingMs(clockConfig, nowMs);
  const stopwatchElapsedMs = getStopwatchElapsedMs(clockConfig, nowMs);
  const pomodoroRemainingMs = getPomodoroRemainingMs(clockConfig, nowMs);

  const primaryDisplay = (() => {
    if (clockConfig.mode === 'countdown') {
      return formatDuration(countdownRemainingMs);
    }

    if (clockConfig.mode === 'stopwatch') {
      return formatDuration(stopwatchElapsedMs);
    }

    if (clockConfig.mode === 'pomodoro') {
      return formatDuration(pomodoroRemainingMs);
    }

    return formatClockTime(nowDate, userTimezone);
  })();

  const secondaryLabel = (() => {
    if (clockConfig.mode === 'countdown') {
      if (clockConfig.countdownRunning) {
        return 'Running countdown';
      }

      if (clockConfig.countdownRemainingMs === null) {
        return 'Countdown ready';
      }

      return clockConfig.countdownRemainingMs === 0 ? 'Time is up' : 'Countdown paused';
    }

    if (clockConfig.mode === 'stopwatch') {
      return clockConfig.stopwatchRunning ? 'Running stopwatch' : 'Stopwatch paused';
    }

    if (clockConfig.mode === 'pomodoro') {
      return clockConfig.pomodoroPhase === 'focus'
        ? `Focus · ${clockConfig.pomodoroCompletedCycles} cycles`
        : `Break · ${clockConfig.pomodoroCompletedCycles} cycles`;
    }

    return `${formatClockDate(nowDate, userTimezone)} · ${currentTimeZoneLabel}`;
  })();
  const areaScale = Math.sqrt(
    (measuredSize.width * measuredSize.height) / (360 * 360),
  );
  const displayScale = 1 + Math.max(0, areaScale - 1) * 1.9;
  const primaryFontSize = `${Math.min(9.5, 2.6 * displayScale)}rem`;

  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center justify-start gap-2">
        <button
          type="button"
          onClick={cycleMode}
          className="inline-flex items-center gap-2 rounded-2xl border px-3 py-2 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          {currentModeLabel}
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <section
          className="flex h-full min-h-0 flex-col justify-center rounded-[1.75rem] border px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
        >
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            {secondaryLabel}
          </p>
          <div
            className="mt-3 font-black tracking-[-0.06em] text-[var(--text-primary)]"
            style={{ fontSize: primaryFontSize }}
          >
            {primaryDisplay}
          </div>
        </section>
      </div>

      {clockConfig.mode === 'countdown' ? (
        <section
          className="rounded-[1.5rem] border p-3"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => updateConfig({
                countdownRunning: !clockConfig.countdownRunning,
                countdownTargetAt: clockConfig.countdownRunning
                  ? null
                  : new Date(nowMs + (countdownRemainingMs || clockConfig.countdownDurationMs)).toISOString(),
                countdownRemainingMs: clockConfig.countdownRunning ? countdownRemainingMs : null,
              })}
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
              style={{ borderColor: 'var(--surface-border)' }}
              aria-label={clockConfig.countdownRunning ? 'Pause countdown' : 'Start countdown'}
            >
              {clockConfig.countdownRunning ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              type="button"
              onClick={() => updateConfig({
                countdownRunning: false,
                countdownTargetAt: null,
                countdownRemainingMs: null,
              })}
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
              style={{ borderColor: 'var(--surface-border)' }}
              aria-label="Reset countdown"
            >
              <RotateCcw size={16} />
            </button>
          </div>

        </section>
      ) : null}

      {clockConfig.mode === 'stopwatch' ? (
        <section
          className="rounded-[1.5rem] border p-3"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => updateConfig({
                stopwatchRunning: !clockConfig.stopwatchRunning,
                stopwatchStartedAt: clockConfig.stopwatchRunning ? null : new Date(nowMs).toISOString(),
                stopwatchElapsedMs,
              })}
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
              style={{ borderColor: 'var(--surface-border)' }}
              aria-label={clockConfig.stopwatchRunning ? 'Pause stopwatch' : 'Start stopwatch'}
            >
              {clockConfig.stopwatchRunning ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              type="button"
              onClick={() => updateConfig({
                stopwatchElapsedMs: 0,
                stopwatchStartedAt: null,
                stopwatchRunning: false,
              })}
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
              style={{ borderColor: 'var(--surface-border)' }}
              aria-label="Reset stopwatch"
            >
              <RotateCcw size={16} />
            </button>
          </div>
        </section>
      ) : null}

      {clockConfig.mode === 'pomodoro' ? (
        <section
          className="rounded-[1.5rem] border p-3"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="rounded-xl px-3 py-2 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
              {clockConfig.pomodoroPhase === 'focus' ? 'Focus' : 'Break'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextRunning = !clockConfig.pomodoroRunning;
                  updateConfig({
                    pomodoroRunning: nextRunning,
                    pomodoroTargetAt: nextRunning
                      ? new Date(nowMs + pomodoroRemainingMs).toISOString()
                      : null,
                    pomodoroRemainingMs: nextRunning ? null : pomodoroRemainingMs,
                  });
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
                style={{ borderColor: 'var(--surface-border)' }}
                aria-label={clockConfig.pomodoroRunning ? 'Pause pomodoro' : 'Start pomodoro'}
              >
                {clockConfig.pomodoroRunning ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button
                type="button"
                onClick={() => updateConfig({
                  pomodoroPhase: 'focus',
                  pomodoroRunning: false,
                  pomodoroTargetAt: null,
                  pomodoroRemainingMs: null,
                  pomodoroCompletedCycles: 0,
                })}
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
                style={{ borderColor: 'var(--surface-border)' }}
                aria-label="Reset pomodoro"
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </div>

        </section>
      ) : null}
    </div>
  );
};
