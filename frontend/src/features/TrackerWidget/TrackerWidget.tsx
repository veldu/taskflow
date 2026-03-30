import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { TaskEntity, TrackerWidgetConfig } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { formatTrackerDuration } from './trackerUtils';
import { getWorkflowColumnsForTask } from '../tasks/taskWorkflowUtils';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { formatMinutesAsHoursAndMinutes } from '../../lib/taskTime';

interface TrackerWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: TrackerWidgetConfig) => void;
}

const EMPTY_TASKS: TaskEntity[] = [];
const EMPTY_INITIATIVES: Array<{ id: string; title: string; color: string | null }> = [];

export const TrackerWidget: React.FC<TrackerWidgetProps> = () => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workspaceInitiatives = useInitiativeStore((state) => activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES);
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);

  const trackerActiveTaskId = useWorkspaceUIStore((state) => state.trackerActiveTaskId);
  const setTrackerActiveTaskId = useWorkspaceUIStore((state) => state.setTrackerActiveTaskId);
  const activeTimeEntry = useCalendarStore((state) => activeWorkspaceId ? (state.activeTimeEntryByWorkspace[activeWorkspaceId] ?? null) : null);
  const ensureTrackerBootstrap = useCalendarStore((state) => state.ensureTrackerBootstrap);
  const createTimeEntry = useCalendarStore((state) => state.createTimeEntry);
  const updateTimeEntry = useCalendarStore((state) => state.updateTimeEntry);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void ensureTrackerBootstrap(activeWorkspaceId);
  }, [activeWorkspaceId, ensureTrackerBootstrap]);

  useEffect(() => {
    if (!activeTimeEntry || trackerActiveTaskId === activeTimeEntry.task_id) {
      return;
    }
    setTrackerActiveTaskId(activeTimeEntry.task_id);
  }, [activeTimeEntry, setTrackerActiveTaskId, trackerActiveTaskId]);

  useEffect(() => {
    if (!activeTimeEntry) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [activeTimeEntry]);

  const selectedTaskId = activeTimeEntry?.task_id ?? trackerActiveTaskId;
  const activeTask = useMemo(
    () => (selectedTaskId ? workspaceTasks.find((task) => task.id === selectedTaskId) ?? null : null),
    [selectedTaskId, workspaceTasks],
  );
  const activeTaskState = activeTask ? getWorkflowColumnsForTask(activeTask)[activeTask.current_state_id] ?? null : null;
  const selectedInitiative = useMemo(
    () => workspaceInitiatives.find((initiative) => initiative.id === activeTask?.initiative_id) ?? null,
    [activeTask?.initiative_id, workspaceInitiatives],
  );
  const runningElapsedMs = activeTimeEntry
    ? Math.max(0, nowMs - new Date(activeTimeEntry.started_at).getTime())
    : 0;
  const displayDuration = formatTrackerDuration(runningElapsedMs);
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

  const handleStart = async () => {
    if (!activeWorkspaceId || !activeTask) {
      return;
    }

    await createTimeEntry(activeWorkspaceId, {
      taskId: activeTask.id,
      started_at: new Date().toISOString(),
      ended_at: null,
      source: 'tracker',
      notes: '',
      metadata: {},
    });
  };

  const handlePause = async () => {
    if (!activeWorkspaceId || !activeTimeEntry) {
      return;
    }

    await updateTimeEntry(activeWorkspaceId, activeTimeEntry.id, {
      ended_at: new Date().toISOString(),
    });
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
        <div className={activeTimeEntry ? 'mt-3 pointer-events-none opacity-60' : 'mt-3'}>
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
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Session Timer
            </p>
            <div className="mt-3 text-4xl font-black tracking-[-0.04em] text-[var(--text-primary)]">
              {displayDuration}
            </div>
          </div>
          {selectedInitiative ? (
            <span
              className="rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em]"
              style={{
                borderColor: `${selectedInitiative.color ?? '#94a3b8'}66`,
                color: 'var(--text-primary)',
              }}
            >
              {selectedInitiative.title}
            </span>
          ) : null}
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void handleStart()}
            disabled={!activeTask || Boolean(activeTimeEntry)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
          >
            <Play size={16} />
            {trackerActiveTaskId ? 'Start / Resume' : 'Start'}
          </button>
          <button
            type="button"
            onClick={() => void handlePause()}
            disabled={!activeTimeEntry}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.06)' }}
          >
            <Pause size={16} />
            Pause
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
              {formatMinutesAsHoursAndMinutes(activeTask?.tracked_minutes ?? 0)}
            </p>
          </div>
          <div className="rounded-[1.25rem] border p-3" style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.04)' }}>
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
              Estimate
            </p>
            <p className="mt-2 text-2xl font-black text-[var(--text-primary)]">
              {formatMinutesAsHoursAndMinutes(activeTask?.estimate_minutes, 'No estimate')}
            </p>
          </div>
        </div>
      </section>

    </div>
  );
};
