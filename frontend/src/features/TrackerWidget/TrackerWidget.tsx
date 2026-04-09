import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Pause, Play, Search, X } from 'lucide-react';
import type { TaskEntity, TrackerWidgetConfig } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { formatTrackerDuration, normalizeTrackerConfig } from './trackerUtils';
import { getWorkflowColumnsForTask } from '../tasks/taskWorkflowUtils';
import { formatMinutesAsHoursAndMinutes } from '../../lib/taskTime';

interface TrackerWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: TrackerWidgetConfig) => void;
}

const EMPTY_TASKS: TaskEntity[] = [];
const EMPTY_INITIATIVES: ReturnType<typeof useInitiativeStore.getState>['initiativesByWorkspace'][string] = [];

const parseBackendDateTime = (value: string): number => {
  const trimmedValue = value.trim();
  const normalizedValue = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmedValue)
    ? trimmedValue
    : `${trimmedValue.replace(' ', 'T')}Z`;
  const parsedTimestamp = Date.parse(normalizedValue);

  if (Number.isFinite(parsedTimestamp)) {
    return parsedTimestamp;
  }

  return Date.parse(trimmedValue);
};

export const TrackerWidget: React.FC<TrackerWidgetProps> = ({ config }) => {
  const normalizedConfig = useMemo(() => normalizeTrackerConfig(config), [config]);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceTasks = useTaskStore((state) => (activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS));
  const workspaceInitiatives = useInitiativeStore((state) => (activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES));
  const tasksLoading = useTaskStore((state) => (activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false));
  const tasksLoaded = useTaskStore((state) => (activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false));
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const openEpicEditModal = useWorkspaceUIStore((state) => state.openEpicEditModal);

  const trackerActiveTaskId = useWorkspaceUIStore((state) => state.trackerActiveTaskId);
  const setTrackerActiveTaskId = useWorkspaceUIStore((state) => state.setTrackerActiveTaskId);
  const activeTimeEntry = useCalendarStore((state) => (activeWorkspaceId ? (state.activeTimeEntryByWorkspace[activeWorkspaceId] ?? null) : null));
  const ensureTrackerBootstrap = useCalendarStore((state) => state.ensureTrackerBootstrap);
  const createTimeEntry = useCalendarStore((state) => state.createTimeEntry);
  const updateTimeEntry = useCalendarStore((state) => state.updateTimeEntry);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [taskQuery, setTaskQuery] = useState('');
  const [isTaskPickerOpen, setIsTaskPickerOpen] = useState(false);
  const taskPickerRef = useRef<HTMLDivElement | null>(null);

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
  const activeTaskInitiative = activeTask?.initiative_id
    ? (workspaceInitiatives.find((initiative) => initiative.id === activeTask.initiative_id) ?? null)
    : null;
  const runningElapsedMs = activeTimeEntry
    ? Math.max(0, nowMs - parseBackendDateTime(activeTimeEntry.started_at))
    : 0;
  const displayDuration = formatTrackerDuration(runningElapsedMs);
  const trackerSummary = activeTask
    ? `Total logged: ${formatMinutesAsHoursAndMinutes(activeTask.tracked_minutes)} · Estimate: ${formatMinutesAsHoursAndMinutes(activeTask.estimate_minutes, '--')}`
    : 'Total logged: -- · Estimate: --';
  const focusNote = normalizedConfig.focusNote?.trim() ?? '';

  const visibleTaskOptions = useMemo(() => {
    const query = taskQuery.trim().toLowerCase();
    const normalizedTasks = workspaceTasks.map((task) => {
      const workflowState = getWorkflowColumnsForTask(task)[task.current_state_id] ?? null;
        const searchText = [
        task.title,
        task.description,
        task.initiative_id
          ? (workspaceInitiatives.find((initiative) => initiative.id === task.initiative_id)?.title ?? '')
          : '',
        workflowState?.title ?? '',
        ...(task.tags.map((tag) => tag.label)),
      ]
        .join(' ')
        .toLowerCase();

      return { task, workflowState, searchText };
    });

    const filteredTasks = query
      ? normalizedTasks.filter((entry) => entry.searchText.includes(query))
      : normalizedTasks;

    return filteredTasks.slice(0, 6);
  }, [taskQuery, workspaceInitiatives, workspaceTasks]);

  useEffect(() => {
    if (!isTaskPickerOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (taskPickerRef.current?.contains(target)) {
        return;
      }

      setIsTaskPickerOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsTaskPickerOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTaskPickerOpen]);

  const handleTaskSelect = (task: TaskEntity) => {
    setTrackerActiveTaskId(task.id);
    setTaskQuery('');
    setIsTaskPickerOpen(false);
  };

  const handleClearSelectedTask = () => {
    setTrackerActiveTaskId(null);
    setTaskQuery('');
    setIsTaskPickerOpen(true);
  };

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
    <div className="flex h-full min-h-0 flex-col gap-3">
      <section
        ref={taskPickerRef}
        className="relative rounded-[1.45rem] border p-4 shadow-[0_1px_0_rgba(255,255,255,0.04)]"
        style={{
          borderColor: 'var(--surface-border)',
          background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.03))',
        }}
      >
        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          Active Task
        </p>

        {activeTask ? (
          <div className={activeTimeEntry ? 'mt-3 min-h-8 pointer-events-none opacity-60' : 'mt-3 min-h-8'}>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openTaskDetails(activeTask.id)}
                className="inline-flex min-w-0 flex-1 items-center gap-2 rounded-full border border-transparent px-0 py-1 text-left transition hover:text-[var(--text-primary)]"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeTaskState?.color ?? 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }}
                />
                <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {activeTask.title}
                </span>
              </button>

              {activeTaskInitiative ? (
                <button
                  type="button"
                  onClick={() => openEpicEditModal(activeTaskInitiative.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition hover:brightness-110"
                  style={{
                    borderColor: `${activeTaskInitiative.color ?? '#38bdf8'}4d`,
                    background: `${activeTaskInitiative.color ?? '#38bdf8'}14`,
                  }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeTaskInitiative.color ?? '#38bdf8' }} />
                  {activeTaskInitiative.title}
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => openTaskDetails(activeTask.id)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-transparent text-[var(--text-secondary)] transition hover:bg-[rgba(255,255,255,0.06)] hover:text-[var(--text-primary)]"
                aria-label="Open task"
                title="Open task"
              >
                <ArrowUpRight size={14} strokeWidth={2.3} />
              </button>

              <button
                type="button"
                onClick={handleClearSelectedTask}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-transparent text-[var(--text-secondary)] transition hover:bg-[rgba(255,255,255,0.06)] hover:text-[var(--text-primary)]"
                aria-label="Clear selected task"
                title="Clear selected task"
              >
                <X size={14} strokeWidth={2.3} />
              </button>
            </div>

            {focusNote ? (
              <p className="mt-3 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                {focusNote}
              </p>
            ) : null}
          </div>
        ) : (
          <div className={activeTimeEntry ? 'mt-3 min-h-8 pointer-events-none opacity-60' : 'mt-3 min-h-8'}>
            <label
              className="flex h-8 items-center gap-2 rounded-2xl border px-3 transition focus-within:border-[var(--surface-border)]"
              style={{
                borderColor: 'var(--surface-border)',
                background: 'rgba(255,255,255,0.03)',
              }}
            >
              <Search size={14} className="shrink-0 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={taskQuery}
                onChange={(event) => {
                  setTaskQuery(event.target.value);
                  setIsTaskPickerOpen(true);
                }}
                onFocus={() => setIsTaskPickerOpen(true)}
                placeholder={tasksLoading || !tasksLoaded ? 'Loading tasks...' : 'Search or select task...'}
                disabled={tasksLoading || !tasksLoaded}
                className="w-full bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] disabled:cursor-not-allowed"
              />
            </label>

            {isTaskPickerOpen ? (
              <div
                className="absolute left-4 right-4 top-[calc(100%+0.5rem)] z-20 max-h-64 overflow-y-auto rounded-[1.2rem] border p-2 shadow-[0_20px_50px_rgba(0,0,0,0.22)]"
                style={{
                  borderColor: 'var(--surface-border)',
                  background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 88%, var(--text-primary) 12%)',
                }}
              >
                {tasksLoading || !tasksLoaded ? (
                  <div className="px-3 py-3 text-sm text-[var(--text-secondary)]">
                    Loading tasks...
                  </div>
                ) : visibleTaskOptions.length > 0 ? (
                  visibleTaskOptions.map(({ task, workflowState }) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => handleTaskSelect(task)}
                      className="flex w-full items-start gap-3 rounded-[1rem] px-3 py-2.5 text-left transition hover:bg-[rgba(255,255,255,0.06)]"
                    >
                      <span
                        className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: workflowState?.color ?? 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-[var(--text-primary)]">
                          {task.title}
                        </span>
                        <span className="mt-0.5 block text-[12px] text-[var(--text-secondary)]">
                          {workflowState?.title ?? 'Task'}
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="px-3 py-3 text-sm text-[var(--text-secondary)]">
                    No matching tasks.
                  </div>
                )}
              </div>
            ) : null}

            {focusNote ? (
              <p className="mt-3 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                {focusNote}
              </p>
            ) : null}
          </div>
        )}
      </section>

      <section
        className="rounded-[1.55rem] border p-5 shadow-[0_1px_0_rgba(255,255,255,0.04)]"
        style={{
          borderColor: 'var(--surface-border)',
          background: 'var(--surface-1)',
        }}
      >
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Session Timer
            </p>
            <div className="mt-3 text-[3rem] font-black leading-none tracking-[-0.05em] text-[var(--text-primary)]">
              {displayDuration}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleStart()}
            disabled={!activeTask || Boolean(activeTimeEntry)}
            className="inline-flex items-center justify-center gap-2 rounded-full px-1 py-1.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[rgba(255,255,255,0.06)] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: 'transparent' }}
          >
            <Play size={16} />
            {trackerActiveTaskId ? 'Start / Resume' : 'Start'}
          </button>
          <button
            type="button"
            onClick={() => void handlePause()}
            disabled={!activeTimeEntry}
            className="inline-flex items-center justify-center gap-2 rounded-full px-1 py-1.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[rgba(255,255,255,0.06)] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: 'transparent' }}
          >
            <Pause size={16} />
            Pause
          </button>
        </div>

        <p className="mt-4 text-[12px] text-[var(--text-secondary)]">
          {trackerSummary}
        </p>
      </section>
    </div>
  );
};
