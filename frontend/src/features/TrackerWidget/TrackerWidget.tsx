import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, Square, TimerReset } from 'lucide-react';
import type { TaskEntity, TrackerWidgetConfig } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { formatTrackerDuration } from './trackerUtils';
import { getWorkflowColumnsForTask } from '../tasks/taskWorkflowUtils';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';

interface TrackerWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: TrackerWidgetConfig) => void;
}

const EMPTY_TASKS: TaskEntity[] = [];

export const TrackerWidget: React.FC<TrackerWidgetProps> = ({ widgetId: _widgetId, config: _config, onConfigChange: _onConfigChange }) => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const updateTask = useTaskStore((state) => state.updateTask);
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);

  const trackerActiveTaskId = useWorkspaceUIStore((state) => state.trackerActiveTaskId);
  const trackerRunning = useWorkspaceUIStore((state) => state.trackerRunning);
  const trackerStartedAt = useWorkspaceUIStore((state) => state.trackerStartedAt);
  const trackerAccumulatedMs = useWorkspaceUIStore((state) => state.trackerAccumulatedMs);
  const setTrackerActiveTaskId = useWorkspaceUIStore((state) => state.setTrackerActiveTaskId);
  const startTracker = useWorkspaceUIStore((state) => state.startTracker);
  const pauseTracker = useWorkspaceUIStore((state) => state.pauseTracker);
  const stopTracker = useWorkspaceUIStore((state) => state.stopTracker);
  const clearTrackerAccumulated = useWorkspaceUIStore((state) => state.clearTrackerAccumulated);

  const [manualMinutes, setManualMinutes] = useState('15');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!trackerRunning) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [trackerRunning]);

  const activeTask = useMemo(
    () => (trackerActiveTaskId ? workspaceTasks.find((task) => task.id === trackerActiveTaskId) ?? null : null),
    [trackerActiveTaskId, workspaceTasks],
  );
  const runningElapsedMs = trackerRunning && trackerStartedAt
    ? Math.max(0, nowMs - new Date(trackerStartedAt).getTime())
    : 0;
  const pendingTrackedMs = trackerAccumulatedMs + runningElapsedMs;
  const pendingTrackedMinutes = Math.floor(pendingTrackedMs / 60000);
  const displayDuration = formatTrackerDuration(pendingTrackedMs);
  const activeTaskState = activeTask ? getWorkflowColumnsForTask(activeTask)[activeTask.current_state_id] ?? null : null;
  const taskOptions = useMemo<DropdownSelectItem[]>(() => ([
    {
      id: '',
      label: tasksLoading || !tasksLoaded ? 'Loading tasks...' : 'No active task',
      description: tasksLoading || !tasksLoaded ? 'Workspace tasks are still loading' : 'Clear tracker focus',
    },
    ...workspaceTasks.map((task) => ({
      id: task.id,
      label: task.title,
      description: getWorkflowColumnsForTask(task)[task.current_state_id]?.title ?? 'Task',
      color: getWorkflowColumnsForTask(task)[task.current_state_id]?.color,
    })),
  ]), [tasksLoaded, tasksLoading, workspaceTasks]);

  const persistTrackedMinutes = async (minutesToAdd: number) => {
    if (!activeWorkspaceId || !activeTask || minutesToAdd <= 0) {
      return;
    }

    await updateTask(activeWorkspaceId, activeTask.id, {
      tracked_minutes: activeTask.tracked_minutes + minutesToAdd,
    });
  };

  const handlePause = async () => {
    pauseTracker();
    if (pendingTrackedMinutes > 0) {
      await persistTrackedMinutes(pendingTrackedMinutes);
      clearTrackerAccumulated();
    }
  };

  const handleStop = async () => {
    stopTracker();
    if (pendingTrackedMinutes > 0) {
      await persistTrackedMinutes(pendingTrackedMinutes);
    }
    clearTrackerAccumulated();
  };

  const handleManualLog = async () => {
    const parsedMinutes = Number(manualMinutes);
    if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
      return;
    }

    await persistTrackedMinutes(Math.floor(parsedMinutes));
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <section
        className="rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
      >
        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          Active Task
        </p>
        <div className={trackerRunning ? 'mt-3 pointer-events-none opacity-60' : 'mt-3'}>
          <DropdownSelect
            menuTitle="Active Task"
            items={taskOptions}
            selectedId={trackerActiveTaskId ?? ''}
            onSelect={(id) => setTrackerActiveTaskId(id || null)}
            emptyLabel="No active task"
          />
        </div>
      </section>

      <section
        className="rounded-[1.75rem] border p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          Session Timer
        </p>
        <div className="mt-3 text-4xl font-black tracking-[-0.04em] text-[var(--text-primary)]">
          {displayDuration}
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => startTracker()}
            disabled={!activeTask || trackerRunning}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
          >
            <Play size={16} />
            Start
          </button>
          <button
            type="button"
            onClick={() => void handlePause()}
            disabled={!activeTask || !trackerRunning}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.06)' }}
          >
            <Pause size={16} />
            Pause
          </button>
          <button
            type="button"
            onClick={() => void handleStop()}
            disabled={!activeTask || (!trackerRunning && trackerAccumulatedMs <= 0)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.06)' }}
          >
            <Square size={16} />
            Stop
          </button>
        </div>
      </section>

      <section
        className="rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Focus
            </p>
            <h3 className="mt-2 truncate text-lg font-black text-[var(--text-primary)]">
              {activeTask?.title ?? 'Select a task'}
            </h3>
            {activeTaskState ? (
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]" style={{ borderColor: `${activeTaskState.color}66`, color: 'var(--text-primary)' }}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: activeTaskState.color }} />
                {activeTaskState.title}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => activeTask && openTaskDetails(activeTask.id)}
            disabled={!activeTask}
            className="rounded-xl border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.06)' }}
          >
            Open
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[1.25rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.04)' }}>
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
              Task Total
            </p>
            <p className="mt-2 text-2xl font-black text-[var(--text-primary)]">
              {activeTask ? activeTask.tracked_minutes : 0} min
            </p>
          </div>
          <div className="rounded-[1.25rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.04)' }}>
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
              Estimate
            </p>
            <p className="mt-2 text-2xl font-black text-[var(--text-primary)]">
              {activeTask?.estimate_minutes ?? 0} min
            </p>
          </div>
        </div>
      </section>

      <section
        className="rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
      >
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="1"
            step="5"
            value={manualMinutes}
            onChange={(event) => setManualMinutes(event.target.value)}
            className="flex-1 rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.56)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] outline-none"
          />
          <button
            type="button"
            onClick={() => void handleManualLog()}
            disabled={!activeTask}
            className="inline-flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
          >
            <TimerReset size={16} />
            Log Minutes
          </button>
        </div>
      </section>
    </div>
  );
};
