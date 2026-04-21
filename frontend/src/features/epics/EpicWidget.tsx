import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { EpicWidgetConfig } from '../../types/widget';
import type { InitiativeEntity } from '../../types/temporal';
import type { TaskEntity } from '../../types/widget';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { deriveInitiativePresentations } from './initiativePresentation';
import { getEpicColor } from './epicUtils';
import { AlertModal } from '../../components/ui/AlertModal';
import { formatMinutesAsHoursAndMinutes } from '../../lib/taskTime';

const EMPTY_INITIATIVES: InitiativeEntity[] = [];
const EMPTY_TASKS: TaskEntity[] = [];

const STATUS_ORDER: Record<InitiativeEntity['status'], number> = {
  active: 0,
  on_hold: 1,
  completed: 2,
  cancelled: 3,
};

const normalizeEpicWidgetConfig = (config: unknown): EpicWidgetConfig => {
  if (config && typeof config === 'object') {
    const c = config as Record<string, unknown>;
    return {
      version: 1,
      showCompleted: typeof c.showCompleted === 'boolean' ? c.showCompleted : true,
    };
  }
  return { version: 1, showCompleted: true };
};

const formatTargetDate = (dateStr: string): string => {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

interface EpicWidgetProps {
  widgetId: string;
  config: unknown;
  onConfigChange: (config: EpicWidgetConfig) => void;
}

interface EpicWidgetSettingsProps {
  config: unknown;
  onConfigChange: (config: EpicWidgetConfig) => void;
}

interface EpicRowProps {
  epic: InitiativeEntity;
  onOpen: () => void;
  onDelete: () => void;
}

const EpicRow: React.FC<EpicRowProps> = ({ epic, onOpen, onDelete }) => {
  const color = getEpicColor(epic.color);
  const progress = Math.round((epic.progress ?? 0) * 100);
  const isDimmed = epic.status === 'completed' || epic.status === 'cancelled';
  const trackedLabel = formatMinutesAsHoursAndMinutes(epic.total_tracked_minutes);
  const estimateLabel = formatMinutesAsHoursAndMinutes(epic.total_estimate_minutes, '--');

  return (
    <div
      className={[
        'group relative w-full rounded-[1.25rem] border px-4 py-3 text-left transition-colors cursor-pointer',
        isDimmed ? 'opacity-40' : '',
      ].join(' ')}
      style={{
        borderColor: 'var(--surface-border)',
        background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.02))',
      }}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(); }}
    >
      {/* Line 1: dot + name + delete */}
      <div className="flex items-center gap-2.5">
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: color }}
        />
        <span className="min-w-0 flex-1 truncate text-[14px] font-bold leading-5 text-[var(--text-primary)]">
          {epic.title}
        </span>
        <button
          type="button"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] opacity-0 transition-all group-hover:opacity-100 hover:bg-red-500/10 hover:text-red-400"
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          aria-label="Delete epic"
        >
          <Trash2 size={13} />
        </button>
      </div>

      {/* Line 2: progress bar + count + date */}
      <div className="mt-2.5 flex items-center gap-2.5">
        <div
          className="relative h-[5px] flex-1 overflow-hidden rounded-full"
          style={{ background: 'rgba(255,255,255,0.06)' }}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
            style={{ width: `${progress}%`, background: color + 'b3' }}
          />
        </div>
        <span className="shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
          {epic.completed_task_count}/{epic.total_task_count}
        </span>
        {epic.target_date ? (
          <span className="shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
            · {formatTargetDate(epic.target_date)}
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex items-center gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
        <span className="truncate">Tracked {trackedLabel}</span>
        <span aria-hidden="true">·</span>
        <span className="truncate">Estimate {estimateLabel}</span>
      </div>
    </div>
  );
};

export const EpicWidgetSettings: React.FC<EpicWidgetSettingsProps> = ({
  config,
  onConfigChange,
}) => {
  const epicConfig = useMemo(() => normalizeEpicWidgetConfig(config), [config]);

  return (
    <div className="space-y-4">
      <div
        className="rounded-[1.25rem] border p-4"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={epicConfig.showCompleted}
            onChange={(event) => onConfigChange({
              ...epicConfig,
              showCompleted: event.target.checked,
            })}
            className="mt-1"
          />
          <span>
            <span className="block text-sm font-bold text-[var(--text-primary)]">
              Show completed epics
            </span>
            <span className="mt-1 block text-sm text-[var(--text-secondary)]">
              Displays completed and cancelled epics at the bottom of the list.
            </span>
          </span>
        </label>
      </div>
    </div>
  );
};

export const EpicWidget: React.FC<EpicWidgetProps> = ({
  widgetId,
  config,
  onConfigChange,
}) => {
  void widgetId;
  void onConfigChange;

  const epicConfig = useMemo(() => normalizeEpicWidgetConfig(config), [config]);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceInitiatives = useInitiativeStore((state) =>
    activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES,
  );
  const initiativesLoaded = useInitiativeStore((state) =>
    activeWorkspaceId ? (state.initiativesLoadedByWorkspace[activeWorkspaceId] ?? false) : false,
  );
  const initiativesLoading = useInitiativeStore((state) =>
    activeWorkspaceId ? (state.initiativesLoadingByWorkspace[activeWorkspaceId] ?? false) : false,
  );
  const loadWorkspaceInitiatives = useInitiativeStore((state) => state.loadWorkspaceInitiatives);
  const deleteInitiative = useInitiativeStore((state) => state.deleteInitiative);
  const workspaceTasks = useTaskStore((state) =>
    activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS,
  );
  const openEpicEditModal = useWorkspaceUIStore((state) => state.openEpicEditModal);
  const openEpicCreateModal = useWorkspaceUIStore((state) => state.openEpicCreateModal);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    void loadWorkspaceInitiatives(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceInitiatives]);

  const presentedEpics = useMemo(
    () => deriveInitiativePresentations(workspaceInitiatives, workspaceTasks),
    [workspaceInitiatives, workspaceTasks],
  );

  const visibleEpics = useMemo(() => {
    const filtered = epicConfig.showCompleted
      ? presentedEpics
      : presentedEpics.filter((e) => e.status === 'active' || e.status === 'on_hold');

    return [...filtered].sort((a, b) => {
      const statusDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (statusDiff !== 0) return statusDiff;
      if (a.status === 'active') return (a.progress ?? 0) - (b.progress ?? 0);
      return a.title.localeCompare(b.title);
    });
  }, [presentedEpics, epicConfig.showCompleted]);

  const deleteTargetEpic = useMemo(
    () => deleteTargetId ? presentedEpics.find((e) => e.id === deleteTargetId) ?? null : null,
    [deleteTargetId, presentedEpics],
  );

  const isLoading = !initiativesLoaded && initiativesLoading;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto pr-1">
        <div className="space-y-2">
          {isLoading ? (
            <div
              className="rounded-[1.25rem] px-4 py-3 text-sm text-[var(--text-secondary)]"
              style={{ background: 'var(--surface-1)' }}
            >
              Loading epics...
            </div>
          ) : visibleEpics.length === 0 ? (
            <div
              className="flex flex-col items-center gap-3 rounded-[1.35rem] border border-dashed p-8 text-center"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
            >
              <p className="text-sm text-[var(--text-secondary)]">No epics yet</p>
              <button
                type="button"
                onClick={() => openEpicCreateModal()}
                className="rounded-full border px-3 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[rgba(255,255,255,0.06)] hover:text-[var(--text-primary)]"
                style={{ borderColor: 'var(--surface-border)' }}
              >
                New epic
              </button>
            </div>
          ) : (
            visibleEpics.map((epic) => (
              <EpicRow
                key={epic.id}
                epic={epic}
                onOpen={() => openEpicEditModal(epic.id)}
                onDelete={() => setDeleteTargetId(epic.id)}
              />
            ))
          )}
        </div>
      </div>

      {!isLoading && visibleEpics.length > 0 ? (
        <button
          type="button"
          onClick={() => openEpicCreateModal()}
          className="group flex w-full shrink-0 items-center gap-2.5 rounded-full bg-transparent px-3 py-2 transition-colors hover:bg-[var(--bg-surface-hover)]"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] opacity-75 transition-colors group-hover:opacity-100 group-hover:text-[var(--text-primary)]">
            <Plus size={14} />
          </span>
          <span className="text-sm font-medium text-[var(--text-secondary)]">
            New epic
          </span>
        </button>
      ) : null}

      <AlertModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={async () => {
          if (!activeWorkspaceId || !deleteTargetId) return;
          await deleteInitiative(activeWorkspaceId, deleteTargetId);
          setDeleteTargetId(null);
        }}
        title="Delete epic?"
        description={`"${deleteTargetEpic?.title ?? 'This epic'}" will be removed. Linked tasks will remain but will no longer be associated with any epic.`}
        confirmLabel="Delete epic"
        variant="danger"
        Icon={Trash2}
        overlayScale={1}
      />

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
      `}</style>
    </div>
  );
};
