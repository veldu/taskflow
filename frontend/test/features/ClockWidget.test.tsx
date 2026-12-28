import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockWidget } from '../../src/features/ClockWidget/ClockWidget';
import { createDefaultClockConfig, normalizeClockConfig } from '../../src/features/ClockWidget/clockUtils';
import type { ClockWidgetConfig } from '../../src/types/widget';

const Harness = ({ initial }: { initial: Partial<ClockWidgetConfig> }) => {
  const [config, setConfig] = useState<ClockWidgetConfig>({ ...createDefaultClockConfig(), ...initial });
  return <ClockWidget widgetId="clock" config={config} onConfigChange={setConfig} />;
};

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('ClockWidget timers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('restores the configured countdown after it finishes', () => {
    render(<Harness initial={{ mode: 'countdown', countdownDurationMs: 60_000 }} />);

    press('Start countdown');
    advance(61_000);
    expect(screen.getByText('Time is up')).toBeInTheDocument();
    expect(screen.getByText('00:00')).toBeInTheDocument();

    press('Reset countdown');
    expect(screen.getByText('01:00')).toBeInTheDocument();
  });

  it('restarts a finished countdown with its full duration', () => {
    render(<Harness initial={{ mode: 'countdown', countdownDurationMs: 60_000 }} />);

    press('Start countdown');
    advance(61_000);
    press('Start countdown');
    expect(screen.getByText('01:00')).toBeInTheDocument();
    expect(screen.getByText('Running countdown')).toBeInTheDocument();
  });

  it.each([
    ['countdown', { mode: 'countdown', countdownDurationMs: 60_000 }],
    ['pomodoro', { mode: 'pomodoro', pomodoroFocusMinutes: 1 }],
  ] as const)('pauses and resets a %s without losing its duration', (name, initial) => {
    render(<Harness initial={initial} />);

    press(`Start ${name}`);
    advance(20_000);
    press(`Pause ${name}`);
    advance(5_000);
    expect(screen.getByText('00:40')).toBeInTheDocument();

    press(`Start ${name}`);
    advance(10_000);
    expect(screen.getByText('00:30')).toBeInTheDocument();

    press(`Reset ${name}`);
    expect(screen.getByText('01:00')).toBeInTheDocument();
  });

  it('repairs a duration that an earlier version overwrote with zero', () => {
    expect(normalizeClockConfig({ mode: 'countdown', countdownDurationMs: 0 }).countdownDurationMs).toBe(300_000);
  });
});
