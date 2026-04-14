import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, Link2, Trash2, X } from 'lucide-react';
import { AlertModal } from '../../components/ui/AlertModal';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { RichTextEditor } from '../../components/editor/RichTextEditor';
import { WorkspaceOverlayLayerProvider } from '../workspace/WorkspaceOverlayScaleContext';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import type { InitiativeEntity } from '../../types/temporal';
import type { TaskEntity } from '../../types/widget';
import { getWorkflowStateForTask, isTaskCompleted } from '../tasks/taskWorkflowUtils';
import { EPIC_STATUS_OPTIONS, getEpicColor, getEpicProgress } from './epicUtils';

interface EpicModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initiative: InitiativeEntity | null;
  relatedTasks: TaskEntity[];
  linkableTasks: TaskEntity[];
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    description: string;
    color: string | null;
    status: InitiativeEntity['status'];
    target_date: string | null;
    taskIdsToLink: string[];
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
  onLinkTask: (taskId: string) => void;
  onUnlinkTask: (taskId: string) => void;
}

const INLINE_TRIGGER_CLASS = 'min-h-[2.4rem] rounded-full border px-3.5 py-1.5 transition-[border-color,background-color,color] hover:brightness-100';
const INLINE_TRIGGER_STYLE = {
  background: 'var(--bg-surface)',
  borderColor: 'var(--border-color)',
  color: 'var(--text-primary)',
} as const;

export const EpicModal: React.FC<EpicModalProps> = ({
  isOpen,
  mode,
  initiative,
  relatedTasks,
  linkableTasks,
  onClose,
  onCreate,
  onSave,
  onDelete,
  onOpenTask,
  onLinkTask,
  onUnlinkTask,
}) => {
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const [title, setTitle] = useState(() => initiative?.title ?? '');
  const [description, setDescription] = useState(() => initiative?.description ?? '');
  const [color, setColor] = useState(() => getEpicColor(initiative?.color));
  const [status, setStatus] = useState<InitiativeEntity['status']>(() => initiative?.status ?? 'active');
  const [targetDate, setTargetDate] = useState(() => initiative?.target_date ?? '');
  const [pendingTaskIds, setPendingTaskIds] = useState<string[]>([]);
  const [initiativeToDelete, setInitiativeToDelete] = useState<InitiativeEntity | null>(null);

  const statusOptions = useMemo<DropdownSelectItem[]>(
    () => EPIC_STATUS_OPTIONS.map((option) => ({ id: option.id, label: option.label })),
    [],
  );

  const selectedStatusOption = useMemo(
    () => statusOptions.find((opt) => opt.id === status) ?? null,
    [status, statusOptions],
  );

  const sortedTasks = useMemo(
    () => [...relatedTasks].sort((left, right) => {
      const leftCompleted = isTaskCompleted(left);
      const rightCompleted = isTaskCompleted(right);
      if (leftCompleted !== rightCompleted) return leftCompleted ? 1 : -1;
      if ((left.due_date ?? '') !== (right.due_date ?? '')) {
        return (left.due_date ?? '9999-99-99').localeCompare(right.due_date ?? '9999-99-99');
      }
      return right.updated_at.localeCompare(left.updated_at);
    }),
    [relatedTasks],
  );

  const pendingTasks = useMemo(
    () => linkableTasks.filter((task) => pendingTaskIds.includes(task.id)),
    [linkableTasks, pendingTaskIds],
  );

  const alreadyLinkedIds = useMemo(
    () => new Set([...relatedTasks.map((t) => t.id), ...pendingTaskIds]),
    [relatedTasks, pendingTaskIds],
  );

  const linkableTaskItems = useMemo<DropdownSelectItem[]>(
    () => linkableTasks
      .filter((task) => !alreadyLinkedIds.has(task.id))
      .map((task) => ({
        id: task.id,
        label: task.title,
        description: getWorkflowStateForTask(task)?.title,
      })),
    [linkableTasks, alreadyLinkedIds],
  );

  const completedTaskCount = useMemo(
    () => relatedTasks.filter((task) => isTaskCompleted(task)).length,
    [relatedTasks],
  );
  const totalTaskCount = relatedTasks.length;
  const progress = getEpicProgress(completedTaskCount, totalTaskCount);
  const canSubmit = Boolean(title.trim());

  // Displayed tasks: edit = real linked, create = pending selections
  const displayedTasks = mode === 'edit' ? sortedTasks : pendingTasks;

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [title, isOpen]);

  const handleLinkTask = (taskId: string) => {
    if (mode === 'edit') {
      onLinkTask(taskId);
    } else {
      setPendingTaskIds((ids) => [...ids, taskId]);
    }
  };

  if (typeof document === 'undefined') return null;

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
                className="absolute inset-0 bg-black/28"
                style={{
                  backdropFilter: 'blur(16px) saturate(1.02)',
                  WebkitBackdropFilter: 'blur(16px) saturate(1.02)',
                }}
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                onClick={onClose}
              />

              <motion.section
                role="dialog"
                aria-modal="true"
                {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                className="relative z-10 flex max-h-[calc(100vh-2.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border shadow-[0_48px_140px_-32px_rgba(0,0,0,0.44)]"
                style={{
                  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)',
                  background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)',
                }}
              >
                {/* Close */}
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute right-5 top-5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] transition-[background-color,color] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] sm:right-6 sm:top-6"
                  style={{ background: 'transparent' }}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>

                {/* Scrollable content */}
                <div className="min-h-0 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
                  <div className="mx-auto flex w-full max-w-[900px] flex-col gap-5">

                    {/* Header */}
                    <header className="w-full">
                      <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                        {mode === 'create' ? 'Create Epic' : 'Epic Details'}
                      </p>
                      <textarea
                        ref={titleRef}
                        rows={1}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Epic title"
                        className="mt-1 w-full resize-none overflow-hidden border-0 bg-transparent p-0 pr-12 text-[clamp(1.7rem,3.5vw,2.2rem)] font-extrabold leading-[1.1] tracking-[-0.04em] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                      />

                      {/* Inline metadata pills */}
                      <div className="mt-4 flex flex-wrap items-center gap-2.5">
                        {/* Color */}
                        <div
                          className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5"
                          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                        >
                          <ColorPickerPopover color={color} onChange={setColor} size="sm" />
                          <span className="text-sm font-medium text-[var(--text-secondary)]">Color</span>
                        </div>

                        {/* Status */}
                        <div className="relative z-20">
                          <DropdownSelect
                            menuTitle="Status"
                            items={statusOptions}
                            selectedId={status}
                            onSelect={(value) => setStatus(value as InitiativeEntity['status'])}
                            clearable={false}
                            triggerClassName={INLINE_TRIGGER_CLASS}
                            triggerStyle={INLINE_TRIGGER_STYLE}
                            renderTriggerContent={({ isOpen: isStatusOpen }) => (
                              <div className="flex min-w-0 items-center gap-2 leading-none">
                                <span className="text-xs leading-none text-[var(--text-secondary)]">Status:</span>
                                <span className="text-sm font-medium leading-none text-[var(--text-primary)]">
                                  {selectedStatusOption?.label ?? 'Active'}
                                </span>
                                <ChevronDown
                                  size={13}
                                  className={`shrink-0 text-[var(--text-secondary)] transition-transform ${isStatusOpen ? 'rotate-180' : ''}`}
                                />
                              </div>
                            )}
                          />
                        </div>

                        {/* Target date — native input styled as pill */}
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={targetDate}
                            onChange={(e) => setTargetDate(e.target.value)}
                            aria-label="Target date"
                            className="rounded-full border px-3 py-1.5 text-sm font-semibold [color-scheme:dark] cursor-pointer outline-none"
                            style={{
                              borderColor: 'var(--border-color)',
                              background: 'var(--bg-surface)',
                              color: targetDate ? 'var(--text-primary)' : 'var(--text-secondary)',
                            }}
                          />
                          {targetDate ? (
                            <button
                              type="button"
                              onClick={() => setTargetDate('')}
                              className="text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                            >
                              Clear
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </header>

                    {/* Body */}
                    <div className="grid min-w-0 gap-5 [grid-template-columns:minmax(0,1fr)_clamp(18rem,28vw,22rem)]">
                      {/* Left: description */}
                      <section>
                        <div
                          className="overflow-hidden rounded-[1.35rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                        >
                          <RichTextEditor
                            value={description}
                            onChange={setDescription}
                            placeholder="Describe the outcome, scope or milestone..."
                            className="h-[clamp(16rem,38vh,28rem)] min-h-0"
                          />
                        </div>
                      </section>

                      {/* Right: progress (edit only) + linked tasks */}
                      <section className="flex min-w-0 flex-col gap-3">
                        {mode === 'edit' ? (
                          <div
                            className="rounded-[1.35rem] border px-4 py-3"
                            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">Progress</span>
                              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                                {completedTaskCount}/{totalTaskCount}
                              </span>
                            </div>
                            <div className="mt-2.5 h-[3px] rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }}>
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{ width: `${progress}%`, background: color }}
                              />
                            </div>
                          </div>
                        ) : null}

                        {/* Linked tasks */}
                        <div className="flex min-w-0 flex-col gap-2">
                          <span className="px-1 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                            Linked Tasks
                          </span>

                          <div className="flex flex-col gap-2 overflow-y-auto" style={{ maxHeight: '16rem' }}>
                          {displayedTasks.length > 0 ? displayedTasks.map((task) => {
                            const state = getWorkflowStateForTask(task);
                            const completed = isTaskCompleted(task);
                            const isPending = mode === 'create';
                            return (
                              <div
                                key={task.id}
                                className="group flex w-full items-center gap-3 rounded-[1.1rem] border px-3 py-2.5"
                                style={{ borderColor: 'var(--border-color)', background: 'rgba(255,255,255,0.03)' }}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className={`truncate text-[13px] font-semibold text-[var(--text-primary)] ${completed ? 'line-through opacity-55' : ''}`}>
                                    {task.title}
                                  </p>
                                  {state ? (
                                    <span
                                      className="mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.08em]"
                                      style={{
                                        borderColor: `${state.color}55`,
                                        color: state.color,
                                        background: `${state.color}16`,
                                      }}
                                    >
                                      {state.title}
                                    </span>
                                  ) : null}
                                </div>
                                {isPending ? (
                                  <button
                                    type="button"
                                    onClick={() => setPendingTaskIds((ids) => ids.filter((id) => id !== task.id))}
                                    className="shrink-0 text-[var(--text-secondary)] opacity-0 transition group-hover:opacity-100 hover:text-[var(--text-primary)]"
                                    aria-label="Remove"
                                  >
                                    <X size={13} />
                                  </button>
                                ) : (
                                  <div className="flex shrink-0 items-center gap-2.5">
                                    <button
                                      type="button"
                                      onClick={() => onUnlinkTask(task.id)}
                                      className="text-[var(--text-secondary)] opacity-0 transition group-hover:opacity-100 hover:text-[var(--text-primary)]"
                                      aria-label="Unlink task"
                                    >
                                      <X size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onOpenTask(task.id)}
                                      className="text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                                    >
                                      <ArrowUpRight size={13} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          }) : (
                            <div
                              className="rounded-[1.1rem] border border-dashed px-4 py-4 text-[13px] text-[var(--text-secondary)]"
                              style={{ borderColor: 'var(--border-color)', background: 'rgba(255,255,255,0.02)' }}
                            >
                              No tasks linked yet.
                            </div>
                          )}
                          </div>

                          {/* Link task dropdown */}
                          <div className="relative z-10">
                            <DropdownSelect
                              menuTitle="Link task"
                              items={linkableTaskItems}
                              selectedId={null}
                              onSelect={(taskId) => { if (taskId) handleLinkTask(taskId); }}
                              clearable={false}
                              searchable
                              searchPlaceholder="Search tasks..."
                              emptyLabel="All tasks are linked"
                              triggerClassName="w-full rounded-[1.1rem] border border-dashed px-3 py-2 text-left transition hover:bg-[rgba(255,255,255,0.04)]"
                              triggerStyle={{ borderColor: 'var(--border-color)', background: 'rgba(255,255,255,0.02)', color: 'var(--text-secondary)' }}
                              renderTriggerContent={() => (
                                <div className="flex items-center gap-2 text-[13px] font-semibold">
                                  <Link2 size={13} />
                                  <span>Link task</span>
                                </div>
                              )}
                            />
                          </div>
                        </div>
                      </section>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div
                  className="flex items-center justify-between gap-3 border-t px-5 py-4 sm:px-8"
                  style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
                >
                  <div>
                    {mode === 'edit' && initiative ? (
                      <button
                        type="button"
                        onClick={() => setInitiativeToDelete(initiative)}
                        className="inline-flex items-center gap-2 rounded-full border border-red-400/20 bg-red-500/8 px-3.5 py-2 text-[13px] font-bold text-red-300 transition hover:bg-red-500/14"
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border px-4 py-2 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] hover:text-[var(--text-primary)]"
                      style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!canSubmit}
                      onClick={() => {
                        const payload = { title: title.trim(), description, color, status, target_date: targetDate || null };
                        if (mode === 'create') {
                          void onCreate({ ...payload, taskIdsToLink: pendingTaskIds });
                          return;
                        }
                        if (initiative) void onSave(initiative.id, payload);
                      }}
                      className="rounded-full px-4 py-2 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-50"
                      style={{
                        background: 'var(--text-primary)',
                        color: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),1)',
                      }}
                    >
                      {mode === 'create' ? 'Create' : 'Save'}
                    </button>
                  </div>
                </div>
              </motion.section>
            </div>

            {/* AlertModal inside provider so it inherits z-index > 1250 */}
            <WorkspaceOverlayLayerProvider zIndex={1400}>
              <AlertModal
                isOpen={initiativeToDelete !== null}
                onClose={() => setInitiativeToDelete(null)}
                onConfirm={() => {
                  if (!initiativeToDelete) return;
                  void onDelete(initiativeToDelete.id);
                  setInitiativeToDelete(null);
                }}
                title="Delete epic?"
                description="This removes the epic container. Linked tasks will remain in the workspace."
                confirmLabel="Delete epic"
                variant="danger"
                Icon={Trash2}
              />
            </WorkspaceOverlayLayerProvider>
          </WorkspaceOverlayLayerProvider>
        ) : null}
      </AnimatePresence>
    </>,
    document.body,
  );
};
