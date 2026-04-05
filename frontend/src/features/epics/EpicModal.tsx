import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, CalendarDays, Layers3, Target, Trash2, X } from 'lucide-react';
import { AlertModal } from '../../components/ui/AlertModal';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { RichTextEditor } from '../../components/editor/RichTextEditor';
import { WorkspaceOverlayLayerProvider } from '../workspace/WorkspaceOverlayScaleContext';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import type { InitiativeEntity } from '../../types/temporal';
import type { TaskEntity } from '../../types/widget';
import { getWorkflowStateForTask, isTaskCompleted } from '../tasks/taskWorkflowUtils';
import { EPIC_STATUS_OPTIONS, formatEpicProgress, getEpicColor, getEpicProgress } from './epicUtils';

interface EpicModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initiative: InitiativeEntity | null;
  relatedTasks: TaskEntity[];
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    description: string;
    color: string | null;
    status: InitiativeEntity['status'];
    target_date: string | null;
  }) => Promise<void> | void;
  onSave: (
    initiativeId: string,
    payload: {
      title: string;
      description: string;
      color: string | null;
      status: InitiativeEntity['status'];
      target_date: string | null;
    },
  ) => Promise<void> | void;
  onDelete: (initiativeId: string) => Promise<void> | void;
  onOpenTask: (taskId: string) => void;
}

const FIELD_LABEL_CLASS = 'mb-2 block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]';
const PANEL_CLASS = 'rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]';
const PANEL_STYLE = { borderColor: 'var(--surface-border)', background: 'var(--surface-2)' } as const;

export const EpicModal: React.FC<EpicModalProps> = ({
  isOpen,
  mode,
  initiative,
  relatedTasks,
  onClose,
  onCreate,
  onSave,
  onDelete,
  onOpenTask,
}) => {
  const [title, setTitle] = useState(() => initiative?.title ?? '');
  const [description, setDescription] = useState(() => initiative?.description ?? '');
  const [color, setColor] = useState(() => getEpicColor(initiative?.color));
  const [status, setStatus] = useState<InitiativeEntity['status']>(() => initiative?.status ?? 'active');
  const [targetDate, setTargetDate] = useState(() => initiative?.target_date ?? '');
  const [initiativeToDelete, setInitiativeToDelete] = useState<InitiativeEntity | null>(null);

  const statusOptions = useMemo<DropdownSelectItem[]>(
    () => EPIC_STATUS_OPTIONS.map((option) => ({
      id: option.id,
      label: option.label,
      description: option.description,
    })),
    [],
  );

  const sortedTasks = useMemo(
    () => [...relatedTasks].sort((left, right) => {
      const leftCompleted = isTaskCompleted(left);
      const rightCompleted = isTaskCompleted(right);
      if (leftCompleted !== rightCompleted) {
        return leftCompleted ? 1 : -1;
      }
      if ((left.due_date ?? '') !== (right.due_date ?? '')) {
        return (left.due_date ?? '9999-99-99').localeCompare(right.due_date ?? '9999-99-99');
      }
      return right.updated_at.localeCompare(left.updated_at);
    }),
    [relatedTasks],
  );
  const completedTaskCount = useMemo(
    () => relatedTasks.filter((task) => isTaskCompleted(task)).length,
    [relatedTasks],
  );
  const totalTaskCount = relatedTasks.length;
  const progress = getEpicProgress(completedTaskCount, totalTaskCount);
  const canSubmit = Boolean(title.trim());

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <>
      <AnimatePresence>
        {isOpen ? (
          <WorkspaceOverlayLayerProvider zIndex={1250}>
            <div
              className="fixed inset-0 z-[1150] flex items-center justify-center p-6"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            >
              <motion.button
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/40 backdrop-blur-sm"
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                onClick={onClose}
              />
              <motion.section
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                className="relative z-10 flex max-h-[calc(100vh-2.5rem)] w-full max-w-6xl flex-col gap-5 overflow-hidden rounded-[2rem] border p-5 shadow-2xl backdrop-blur-2xl sm:p-6"
                style={{
                  borderColor: 'var(--surface-border)',
                  background: 'color-mix(in srgb, var(--surface-3) 84%, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.92))',
                }}
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-black text-[var(--text-primary)]">
                      {mode === 'create' ? 'Create Epic' : 'Epic Details'}
                    </h2>
                    <p className="mt-2 text-sm text-[var(--text-secondary)]">
                      Strategic container for linked tasks, progress and milestone tracking.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                    aria-label="Close epic modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="min-h-0 overflow-y-auto pr-1">
                  <div className="grid min-w-0 gap-5 [grid-template-columns:minmax(0,1fr)_clamp(20rem,31vw,24rem)]">
                    <div className="space-y-5 min-w-0">
                      <section className={PANEL_CLASS} style={PANEL_STYLE}>
                        <div className="mb-4 flex items-center gap-3">
                          <span
                            className="h-4 w-4 rounded-full border border-white/40"
                            style={{ backgroundColor: color }}
                          />
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">Overview</p>
                            <p className="mt-1 text-sm text-[var(--text-secondary)]">Name the epic, describe the outcome and keep the milestone visible.</p>
                          </div>
                        </div>

                        <div className="space-y-4">
                          <div>
                            <label className={FIELD_LABEL_CLASS}>Title</label>
                            <input
                              value={title}
                              onChange={(event) => setTitle(event.target.value)}
                              placeholder="Epic title"
                              className="w-full rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.56)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none placeholder:text-[var(--text-secondary)]"
                            />
                          </div>

                          <div>
                            <label className={FIELD_LABEL_CLASS}>Description</label>
                            <div
                              className="min-h-[16rem] overflow-hidden rounded-[1.5rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] xl:h-[clamp(20rem,42vh,30rem)]"
                              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
                            >
                              <RichTextEditor
                                value={description}
                                onChange={setDescription}
                                placeholder="Describe the outcome, scope or milestone..."
                                className="h-full min-h-0 min-w-0"
                              />
                            </div>
                          </div>
                        </div>
                      </section>

                      <section className={PANEL_CLASS} style={PANEL_STYLE}>
                        <div className="mb-4 flex items-center gap-3">
                          <Layers3 size={16} className="text-[var(--text-secondary)]" />
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">Linked Tasks</p>
                            <p className="mt-1 text-sm text-[var(--text-secondary)]">Progress is derived from the tasks already attached to this epic.</p>
                          </div>
                        </div>

                        <div className="rounded-[1.25rem] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Progress</p>
                              <p className="mt-2 text-lg font-black text-[var(--text-primary)]">{progress}%</p>
                              <p className="mt-1 text-sm text-[var(--text-secondary)]">{formatEpicProgress(completedTaskCount, totalTaskCount)}</p>
                            </div>
                            <Target size={18} className="text-[var(--text-secondary)]" />
                          </div>
                          <div className="mt-4 h-2 rounded-full bg-[rgba(255,255,255,0.08)]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${progress}%`,
                                background: color,
                              }}
                            />
                          </div>
                        </div>

                        <div className="mt-4 space-y-2">
                          {sortedTasks.length > 0 ? sortedTasks.map((task) => {
                            const state = getWorkflowStateForTask(task);
                            const completed = isTaskCompleted(task);
                            return (
                              <button
                                key={task.id}
                                type="button"
                                onClick={() => onOpenTask(task.id)}
                                className="flex w-full items-center justify-between gap-3 rounded-[1.15rem] border px-3 py-3 text-left transition hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] hover:bg-[rgba(255,255,255,0.04)]"
                                style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.03)' }}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className={`truncate text-sm font-semibold text-[var(--text-primary)] ${completed ? 'line-through opacity-65' : ''}`}>
                                    {task.title}
                                  </p>
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                                    {state ? (
                                      <span
                                        className="rounded-full border px-2 py-0.5 font-black uppercase tracking-[0.08em]"
                                        style={{
                                          borderColor: `${state.color}55`,
                                          color: state.color,
                                          background: `${state.color}16`,
                                        }}
                                      >
                                        {state.title}
                                      </span>
                                    ) : null}
                                    {task.due_date ? (
                                      <span className="inline-flex items-center gap-1">
                                        <CalendarDays size={11} />
                                        {task.due_date}
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                                <ArrowUpRight size={14} className="shrink-0 text-[var(--text-secondary)]" />
                              </button>
                            );
                          }) : (
                            <div
                              className="rounded-[1.15rem] border border-dashed px-4 py-5 text-sm text-[var(--text-secondary)]"
                              style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.03)' }}
                            >
                              No tasks are linked yet. Attach this epic from a task to start tracking progress here.
                            </div>
                          )}
                        </div>
                      </section>
                    </div>

                    <div className="space-y-4 min-w-0">
                      <section className={PANEL_CLASS} style={PANEL_STYLE}>
                        <div className="mb-4">
                          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">Settings</p>
                          <p className="mt-1 text-sm text-[var(--text-secondary)]">Color, status and milestone date stay visible across the workspace.</p>
                        </div>

                        <div className="space-y-4">
                          <div>
                            <label className={FIELD_LABEL_CLASS}>Color</label>
                            <div className="flex items-center gap-3 rounded-2xl border px-4 py-3" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
                              <ColorPickerPopover
                                color={color}
                                onChange={setColor}
                                title="Epic color"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--text-primary)]">Epic accent</p>
                                <p className="text-xs text-[var(--text-secondary)]">{color}</p>
                              </div>
                            </div>
                          </div>

                          <div className="relative z-20">
                            <label className={FIELD_LABEL_CLASS}>Status</label>
                            <DropdownSelect
                              menuTitle="Epic status"
                              items={statusOptions}
                              selectedId={status}
                              onSelect={(value) => setStatus(value as InitiativeEntity['status'])}
                            />
                          </div>

                          <div>
                            <label className={FIELD_LABEL_CLASS}>Target Date</label>
                            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <input
                                type="date"
                                value={targetDate}
                                onChange={(event) => setTargetDate(event.target.value)}
                                className="w-full rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.58)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setTargetDate('')}
                                className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-3 py-2 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                              >
                                Clear
                              </button>
                            </div>
                          </div>
                        </div>
                      </section>

                      {mode === 'edit' && initiative ? (
                        <section className={PANEL_CLASS} style={PANEL_STYLE}>
                          <div className="mb-4">
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">Danger Zone</p>
                            <p className="mt-1 text-sm text-[var(--text-secondary)]">Deleting the epic keeps tasks intact, but removes the link from this container.</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setInitiativeToDelete(initiative)}
                            className="inline-flex items-center gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm font-bold text-red-200 transition hover:bg-red-500/16"
                          >
                            <Trash2 size={14} />
                            Delete Epic
                          </button>
                        </section>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-4 py-2.5 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => {
                      const payload = {
                        title: title.trim(),
                        description,
                        color,
                        status,
                        target_date: targetDate || null,
                      };

                      if (mode === 'create') {
                        void onCreate(payload);
                        return;
                      }

                      if (initiative) {
                        void onSave(initiative.id, payload);
                      }
                    }}
                    className="rounded-xl px-4 py-2.5 text-sm font-black text-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),1)] transition disabled:cursor-not-allowed disabled:opacity-50"
                    style={{
                      background: 'var(--text-primary)',
                    }}
                  >
                    {mode === 'create' ? 'Create Epic' : 'Save Epic'}
                  </button>
                </div>
              </motion.section>
            </div>
          </WorkspaceOverlayLayerProvider>
        ) : null}
      </AnimatePresence>

      <AlertModal
        isOpen={initiativeToDelete !== null}
        onClose={() => setInitiativeToDelete(null)}
        onConfirm={() => {
          if (!initiativeToDelete) {
            return;
          }
          void onDelete(initiativeToDelete.id);
          setInitiativeToDelete(null);
        }}
        title="Delete epic?"
        description="This removes the epic container, but linked tasks will remain in the workspace."
        confirmLabel="Delete epic"
        variant="danger"
        Icon={Trash2}
      />
    </>,
    document.body,
  );
};
