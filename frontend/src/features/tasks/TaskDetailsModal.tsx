import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Trash2, X } from 'lucide-react';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { AlertModal } from '../../components/ui/AlertModal';
import type { KanbanTaskTag, TaskEntity, TaskWorkflowState } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { InitiativeEntity, TaskTimeEntryEntity } from '../../types/temporal';
import type { WorkflowEntity } from '../../types/workflow';
import { RichTextEditor } from '../../components/editor/RichTextEditor';
import { getTagTextColor } from '../KanbanWidget/kanbanUtils';
import { WorkspaceOverlayLayerProvider } from '../workspace/WorkspaceOverlayScaleContext';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import {
  formatMinutesAsHoursAndMinutes,
  parseHoursMinutesToMinutes,
  splitMinutesForInputs,
} from '../../lib/taskTime';

interface TaskDetailsModalProps {
  isOpen: boolean;
  task: TaskEntity | null;
  isCreating?: boolean;
  availableTaskTypes: TaskTypeEntity[];
  availableWorkflows: WorkflowEntity[];
  availableInitiatives: InitiativeEntity[];
  recentTimeEntries: TaskTimeEntryEntity[];
  availableTags: KanbanTaskTag[];
  preferredInitiativeId?: string | null;
  onClose: () => void;
  onConsumePreferredInitiative?: () => void;
  onOpenEpicCreate: () => void;
  onOpenEpicEdit: (initiativeId: string) => void;
  onCreate: (
    task: {
      title: string;
      description: string;
      due_date: string | null;
      tags: KanbanTaskTag[];
      workflow_id: string;
      current_state_id: string;
      task_type_id: string | null;
      initiative_id: string | null;
      estimate_minutes: number | null;
    },
  ) => Promise<void> | void;
  onSave: (
    taskId: string,
    patch: {
      title: string;
      description: string;
      due_date: string | null;
      tags: KanbanTaskTag[];
      workflow_id: string;
      current_state_id: string;
      task_type_id: string | null;
      initiative_id: string | null;
      estimate_minutes: number | null;
    },
  ) => void;
  onDeleteTimeEntry: (entryId: string) => Promise<void> | void;
}

type TaskDetailsModalContentProps = Omit<TaskDetailsModalProps, 'task'> & {
  task: TaskEntity;
};

const TAG_COLORS = ['#ef4444', '#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];
const FIELD_LABEL_CLASS = 'mb-2 block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]';
const PANEL_CLASS = 'rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]';
const PANEL_STYLE = { borderColor: 'var(--surface-border)', background: 'var(--surface-2)' } as const;

const TaskDetailsModalContent: React.FC<TaskDetailsModalContentProps> = ({
  isOpen,
  task,
  isCreating = false,
  availableTaskTypes,
  availableWorkflows,
  availableInitiatives,
  recentTimeEntries,
  availableTags,
  preferredInitiativeId,
  onClose,
  onConsumePreferredInitiative,
  onOpenEpicCreate,
  onOpenEpicEdit,
  onCreate,
  onSave,
  onDeleteTimeEntry,
}) => {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [dueDate, setDueDate] = useState(task.due_date ?? '');
  const [workflowId, setWorkflowId] = useState(task.workflow_id);
  const [stateId, setStateId] = useState(task.current_state_id ?? task.column_id);
  const [taskTypeId, setTaskTypeId] = useState(task.task_type_id ?? '');
  const [initiativeId, setInitiativeId] = useState(task.initiative_id ?? '');
  const initialEstimateInput = splitMinutesForInputs(task.estimate_minutes);
  const [estimateHours, setEstimateHours] = useState(initialEstimateInput.hours);
  const [estimateMinutes, setEstimateMinutes] = useState(initialEstimateInput.minutes);
  const [tags, setTags] = useState<KanbanTaskTag[]>(task.tags);
  const [newTagLabel, setNewTagLabel] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0]);
  const [isTagsModalOpen, setIsTagsModalOpen] = useState(false);
  const [timeEntryToDelete, setTimeEntryToDelete] = useState<TaskTimeEntryEntity | null>(null);

  const selectableTags = useMemo(
    () => availableTags.filter((availableTag) => !tags.some((tag) => tag.label.toLowerCase() === availableTag.label.toLowerCase())),
    [availableTags, tags],
  );
  const workflowColumns = useMemo(
    () => task.workflow.columns ?? {},
    [task.workflow.columns],
  );
  const orderedTaskWorkflowStates = useMemo(
    () => (task.workflow.column_order ?? Object.keys(workflowColumns))
      .map((columnId) => workflowColumns[columnId])
      .filter((column): column is TaskWorkflowState => column !== undefined),
    [task.workflow.column_order, workflowColumns],
  );
  const workflowOptions = useMemo<DropdownSelectItem[]>(
    () => availableWorkflows.map((workflow) => ({
      id: workflow.id,
      label: workflow.name,
      description: `${workflow.mode === 'implicit' ? 'Kanban workflow' : 'Reusable workflow'} · ${workflow.states.length} states`,
    })),
    [availableWorkflows],
  );
  const selectedWorkflow = useMemo(
    () => availableWorkflows.find((workflow) => workflow.id === workflowId) ?? null,
    [availableWorkflows, workflowId],
  );
  const orderedSelectedWorkflowStates = useMemo<TaskWorkflowState[]>(() => {
    if (!selectedWorkflow) {
      return orderedTaskWorkflowStates;
    }

    return [...selectedWorkflow.states]
      .sort((left, right) => left.position - right.position)
      .map((state) => ({
        id: state.id,
        title: state.name,
        color: state.color,
        kind: state.category,
      }));
  }, [orderedTaskWorkflowStates, selectedWorkflow]);
  const selectedWorkflowStatesById = useMemo(
    () => Object.fromEntries(orderedSelectedWorkflowStates.map((state) => [state.id, state])),
    [orderedSelectedWorkflowStates],
  );
  const selectedWorkflowInitialState = orderedSelectedWorkflowStates[0] ?? null;
  const isWorkflowChangePending = Boolean(!isCreating && workflowId && workflowId !== task.workflow_id);
  const currentTaskStateId = task.current_state_id ?? task.column_id;
  const effectiveStateId = useMemo(() => {
    if (isWorkflowChangePending) {
      return selectedWorkflowInitialState?.id ?? '';
    }

    if (selectedWorkflowStatesById[stateId]) {
      return stateId;
    }

    return selectedWorkflowStatesById[currentTaskStateId]
      ? currentTaskStateId
      : (selectedWorkflowInitialState?.id ?? currentTaskStateId);
  }, [
    currentTaskStateId,
    isWorkflowChangePending,
    selectedWorkflowInitialState?.id,
    selectedWorkflowStatesById,
    stateId,
  ]);

  const transitionTargets = useMemo(() => {
    if (isWorkflowChangePending) {
      return selectedWorkflowInitialState ? [selectedWorkflowInitialState] : [];
    }

    const explicitAllowedStateIds = task.allowed_transition_state_ids ?? [];
    const allowedIds = explicitAllowedStateIds.length > 0
      ? new Set([currentTaskStateId, ...explicitAllowedStateIds])
      : null;

    return orderedSelectedWorkflowStates.filter((state) => !allowedIds || allowedIds.has(state.id));
  }, [currentTaskStateId, isWorkflowChangePending, orderedSelectedWorkflowStates, selectedWorkflowInitialState, task.allowed_transition_state_ids]);
  const transitionOptions = useMemo<DropdownSelectItem[]>(
    () => transitionTargets.map((state) => ({
      id: state.id,
      label: state.title,
      color: state.color,
    })),
    [transitionTargets],
  );
  const taskTypeOptions = useMemo<DropdownSelectItem[]>(
    () => [
      {
        id: '',
        label: 'No type',
        description: 'Task without a type classification.',
      },
      ...availableTaskTypes.map((taskType) => ({
        id: taskType.id,
        label: taskType.name,
        color: taskType.color,
        description: taskType.default_workflow_id ? 'Has default workflow' : 'No default workflow',
      })),
    ],
    [availableTaskTypes],
  );
  const selectedTaskType = useMemo(
    () => availableTaskTypes.find((taskType) => taskType.id === taskTypeId) ?? null,
    [availableTaskTypes, taskTypeId],
  );
  const initiativeOptions = useMemo<DropdownSelectItem[]>(
    () => [
      {
        id: '',
        label: 'No epic',
        description: 'Task without an initiative.',
      },
      ...availableInitiatives.map((initiative) => ({
        id: initiative.id,
        label: initiative.title,
        color: initiative.color ?? undefined,
        description: `${initiative.completed_task_count}/${initiative.total_task_count} tasks complete`,
      })),
    ],
    [availableInitiatives],
  );
  const selectedInitiative = useMemo(
    () => availableInitiatives.find((initiative) => initiative.id === initiativeId) ?? null,
    [availableInitiatives, initiativeId],
  );
  const showsTaskTypeWorkflowMigrationHint = Boolean(
    !isCreating
    && !isWorkflowChangePending
    && selectedTaskType?.default_workflow_id
    && selectedTaskType.default_workflow_id !== task.workflow_id,
  );
  const currentState = selectedWorkflowStatesById[effectiveStateId]
    ?? workflowColumns[currentTaskStateId]
    ?? workflowColumns[task.column_id]
    ?? null;
  const canSubmit = isCreating ? Boolean(title.trim() && workflowId && effectiveStateId) : true;

  useEffect(() => {
    if (!preferredInitiativeId) {
      return;
    }

    const preferredInitiative = availableInitiatives.find((item) => item.id === preferredInitiativeId);
    if (!preferredInitiative) {
      return;
    }

    setInitiativeId(preferredInitiative.id);
    onConsumePreferredInitiative?.();
  }, [availableInitiatives, onConsumePreferredInitiative, preferredInitiativeId]);

  const handleWorkflowChange = (value: string) => {
    setWorkflowId(value);

    if (!isCreating) {
      return;
    }

    const nextWorkflow = availableWorkflows.find((workflow) => workflow.id === value) ?? null;
    const nextWorkflowInitialState = [...(nextWorkflow?.states ?? [])]
      .sort((left, right) => left.position - right.position)[0];
    setStateId(nextWorkflowInitialState?.id ?? '');
  };

  const createOrAttachTag = () => {
    const label = newTagLabel.trim();
    if (!label) {
      return;
    }

    const lowered = label.toLowerCase();
    if (tags.some((tag) => tag.label.toLowerCase() === lowered)) {
      setNewTagLabel('');
      return;
    }

    const existingTag = availableTags.find((tag) => tag.label.toLowerCase() === lowered);
    setTags((currentTags) => [
      ...currentTags,
      existingTag ?? {
        id: crypto.randomUUID(),
        label,
        color: newTagColor,
      },
    ]);
    setNewTagLabel('');
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && task ? (
        <WorkspaceOverlayLayerProvider zIndex={1200}>
          <div
            className="fixed inset-0 z-[1100] flex items-center justify-center p-6"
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
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              className="relative z-10 flex max-h-[calc(100vh-2.5rem)] w-full max-w-6xl flex-col gap-5 overflow-hidden rounded-[2rem] border p-5 shadow-2xl backdrop-blur-2xl sm:p-6"
              style={{
                borderColor: 'var(--surface-border)',
                background: 'color-mix(in srgb, var(--surface-3) 84%, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.92))',
              }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-[var(--text-primary)]">
                    {isCreating ? 'Create Task' : 'Task Details'}
                  </h2>
                  {currentState ? (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)]" style={{ borderColor: `${currentState.color}66`, backgroundColor: `${currentState.color}20` }}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: currentState.color }} />
                      {currentState.title}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="min-h-0 overflow-y-auto pr-1">
                <div className="grid min-w-0 gap-5 [grid-template-columns:minmax(0,1fr)_clamp(19.5rem,31vw,24rem)]">
                  <div className="min-w-0">
                    <div className="space-y-5">
                      <div>
                        <label className={FIELD_LABEL_CLASS}>
                          Title
                        </label>
                        <input
                          value={title}
                          onChange={(event) => setTitle(event.target.value)}
                          className="w-full rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.56)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none placeholder:text-[var(--text-secondary)]"
                        />
                      </div>

                      <div>
                        <label className={FIELD_LABEL_CLASS}>
                          Description
                        </label>
                        <div
                          className="min-h-[18rem] overflow-hidden rounded-[1.5rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] xl:h-[clamp(22rem,48vh,34rem)]"
                          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
                        >
                          <RichTextEditor
                            value={description}
                            onChange={setDescription}
                            placeholder="Write '/' to see commands..."
                            className="h-full min-h-0 min-w-0"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="space-y-4">
                      <section
                        className={PANEL_CLASS}
                        style={PANEL_STYLE}
                      >
                        <div className="mb-4 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">Structure</p>
                            <p className="mt-1 text-sm text-[var(--text-secondary)]">Workflow, type, epic and current state.</p>
                          </div>
                          {currentState ? (
                            <div className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]" style={{ borderColor: `${currentState.color}55`, backgroundColor: `${currentState.color}16` }}>
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: currentState.color }} />
                              {currentState.title}
                            </div>
                          ) : null}
                        </div>

                        <div className="space-y-4">
                          <div className="relative z-20">
                            <label className={FIELD_LABEL_CLASS}>
                              Workflow
                            </label>
                            <DropdownSelect
                              menuTitle="Workflow"
                              items={workflowOptions}
                              selectedId={workflowId}
                              onSelect={handleWorkflowChange}
                              emptyLabel="No workflows available"
                            />
                            {isWorkflowChangePending ? (
                              <div
                                className="mt-3 rounded-[1.25rem] border px-3 py-2 text-xs text-[var(--text-secondary)]"
                                style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)' }}
                              >
                                Saving will move the task into the selected workflow and place it in the initial state of that workflow.
                              </div>
                            ) : null}
                          </div>

                          <div className="relative z-20">
                            <label className={FIELD_LABEL_CLASS}>
                              Task Type
                            </label>
                            <DropdownSelect
                              menuTitle="Task Type"
                              items={taskTypeOptions}
                              selectedId={taskTypeId}
                              onSelect={setTaskTypeId}
                              emptyLabel="No types available"
                            />
                            {showsTaskTypeWorkflowMigrationHint ? (
                              <div
                                className="mt-3 rounded-[1.25rem] border px-3 py-2 text-xs text-[var(--text-secondary)]"
                                style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)' }}
                              >
                                Saving with this type will move the task into that type&apos;s default workflow and place it in the initial state of that workflow.
                              </div>
                            ) : null}
                          </div>

                          <div className="relative z-10">
                            <label className={FIELD_LABEL_CLASS}>
                              Epic
                            </label>
                            <DropdownSelect
                              menuTitle="Epic"
                              items={initiativeOptions}
                              selectedId={initiativeId}
                              onSelect={setInitiativeId}
                              emptyLabel="No epic"
                            />
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={onOpenEpicCreate}
                                className="inline-flex items-center gap-2 rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
                              >
                                <Plus size={13} />
                                New epic
                              </button>
                              <button
                                type="button"
                                disabled={!selectedInitiative}
                                onClick={() => {
                                  if (!selectedInitiative) {
                                    return;
                                  }
                                  onOpenEpicEdit(selectedInitiative.id);
                                }}
                                className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Edit selected
                              </button>
                            </div>
                          </div>

                          <div className="relative z-20">
                            <label className={FIELD_LABEL_CLASS}>
                              State
                            </label>
                            {isWorkflowChangePending ? (
                              <div
                                className="rounded-[1.5rem] border px-4 py-3 text-sm font-semibold text-[var(--text-primary)]"
                                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
                              >
                                {selectedWorkflowInitialState ? (
                                  <div className="flex items-center gap-2">
                                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedWorkflowInitialState.color }} />
                                    <span>{selectedWorkflowInitialState.title}</span>
                                  </div>
                                ) : (
                                  'The selected workflow has no available states.'
                                )}
                              </div>
                            ) : (
                              <DropdownSelect
                                menuTitle="State"
                                items={transitionOptions}
                                selectedId={stateId}
                                onSelect={setStateId}
                                emptyLabel="No states available"
                              />
                            )}
                          </div>
                        </div>
                      </section>

                      <section
                        className={PANEL_CLASS}
                        style={PANEL_STYLE}
                      >
                        <div className="mb-4">
                          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                            {isCreating ? 'Setup' : 'Timing'}
                          </p>
                          <p className="mt-1 text-sm text-[var(--text-secondary)]">
                            {isCreating
                              ? 'Pick the deadline and effort estimate before creating the task.'
                              : 'Plan effort and keep the deadline visible.'}
                          </p>
                        </div>

                        <div className="space-y-4">
                          <div>
                            <label className={FIELD_LABEL_CLASS}>
                              Deadline
                            </label>
                            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <input
                                type="date"
                                value={dueDate}
                                onChange={(event) => setDueDate(event.target.value)}
                                className="w-full rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.58)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setDueDate('')}
                                className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-3 py-2 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                              >
                                Clear
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <label className="space-y-2">
                              <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                                Hours
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={estimateHours}
                                onChange={(event) => setEstimateHours(event.target.value)}
                                className="w-full rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.58)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none"
                                placeholder="0"
                              />
                            </label>
                            <label className="space-y-2">
                              <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                                Minutes
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="5"
                                value={estimateMinutes}
                                onChange={(event) => setEstimateMinutes(event.target.value)}
                                className="w-full rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.58)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none"
                                placeholder="0"
                              />
                            </label>
                          </div>

                          {!isCreating ? (
                            <div className="rounded-[1.25rem] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] px-4 py-3">
                              <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Tracked</p>
                              <p className="mt-2 text-lg font-black text-[var(--text-primary)]">
                                {formatMinutesAsHoursAndMinutes(task.tracked_minutes)}
                              </p>
                            </div>
                          ) : null}

                          {!isCreating ? (
                            <div className="rounded-[1.25rem] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] px-4 py-3">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Recent Timeline</p>
                                  <p className="mt-1 text-xs text-[var(--text-secondary)]">Latest tracked work for this task.</p>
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
                              <div className="mt-3 space-y-2">
                                {recentTimeEntries.length > 0 ? recentTimeEntries.slice(0, 5).map((entry) => (
                                  <div
                                    key={entry.id}
                                    className="rounded-xl border border-[rgba(255,255,255,0.08)] px-3 py-2 text-sm"
                                    style={{ background: 'rgba(255,255,255,0.04)' }}
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]">
                                        {new Date(entry.started_at).toLocaleString()}
                                      </span>
                                      <span className="shrink-0 text-[var(--text-secondary)]">
                                        {entry.ended_at
                                          ? formatMinutesAsHoursAndMinutes(
                                            Math.max(
                                              0,
                                              Math.floor((new Date(entry.ended_at).getTime() - new Date(entry.started_at).getTime()) / 60000),
                                            ),
                                          )
                                          : 'Running'}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setTimeEntryToDelete(entry)}
                                        className="shrink-0 rounded-full p-1.5 text-[var(--text-secondary)] transition hover:bg-[rgba(239,68,68,0.12)] hover:text-red-300"
                                        aria-label="Delete tracked time entry"
                                        title="Delete tracked time entry"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </div>
                                )) : (
                                  <p className="text-sm text-[var(--text-secondary)]">No tracked entries yet.</p>
                                )}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </section>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsTagsModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] px-3 py-2 text-sm font-bold text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)]"
                  >
                    Manage Tags
                    <span className="rounded-full bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] px-2 py-0.5 text-[11px] font-black uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                      {tags.length}
                    </span>
                  </button>
                  <div className="flex min-w-0 flex-wrap gap-2">
                    {tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag.id}
                        className="rounded-full border px-3 py-1 text-xs font-bold"
                        style={{
                          backgroundColor: tag.color,
                          color: getTagTextColor(tag.color),
                          borderColor: 'rgba(255,255,255,0.22)',
                        }}
                      >
                        {tag.label}
                      </span>
                    ))}
                    {tags.length > 3 ? (
                      <span className="rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] px-3 py-1 text-xs font-bold text-[var(--text-secondary)]">
                        +{tags.length - 3}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl px-4 py-2 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={async () => {
                      const parsedEstimateMinutes = parseHoursMinutesToMinutes(estimateHours, estimateMinutes);
                      const payload = {
                        title: title.trim() || task.title,
                        description,
                        due_date: dueDate || null,
                        tags,
                        workflow_id: workflowId || task.workflow_id,
                        current_state_id: effectiveStateId || currentTaskStateId,
                        task_type_id: taskTypeId || null,
                        initiative_id: initiativeId || null,
                        estimate_minutes: parsedEstimateMinutes,
                      };

                      if (isCreating) {
                        try {
                          await onCreate(payload);
                        } catch (error) {
                          console.error('Error creating task', error);
                          return;
                        }
                      } else {
                        onSave(task.id, payload);
                      }

                      onClose();
                    }}
                    className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)] px-4 py-2 text-sm font-black text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.82)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isCreating ? 'Create task' : 'Save Changes'}
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {isTagsModalOpen ? (
                  <>
                    <motion.button
                      type="button"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setIsTagsModalOpen(false)}
                      className="absolute inset-0 z-20 bg-black/30 backdrop-blur-[2px]"
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 12, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 12, scale: 0.98 }}
                      className="absolute inset-x-6 top-24 z-30 mx-auto flex max-h-[calc(100%-9rem)] w-full max-w-2xl flex-col overflow-hidden rounded-[1.75rem] border shadow-2xl"
                      style={{
                        borderColor: 'var(--surface-border)',
                        background: 'color-mix(in srgb, var(--surface-2) 88%, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9))',
                      }}
                    >
                      <div className="flex items-start justify-between gap-4 border-b border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] px-5 py-4">
                        <div>
                          <h3 className="text-lg font-black text-[var(--text-primary)]">Manage Tags</h3>
                          <p className="mt-1 text-sm text-[var(--text-secondary)]">Attach existing tags or create new ones for this task.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsTagsModalOpen(false)}
                          className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="min-h-0 overflow-y-auto px-5 py-5">
                        <div className="space-y-5">
                          <section>
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">Selected Tags</p>
                              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                                {tags.length} selected
                              </span>
                            </div>
                            <div className={`${PANEL_CLASS} min-h-[5rem]`} style={PANEL_STYLE}>
                              <div className="flex flex-wrap gap-2">
                                {tags.length > 0 ? tags.map((tag) => (
                                  <button
                                    key={tag.id}
                                    type="button"
                                    onClick={() => setTags((currentTags) => currentTags.filter((currentTag) => currentTag.id !== tag.id))}
                                    className="rounded-full border px-3 py-1 text-xs font-bold transition hover:opacity-85"
                                    style={{
                                      backgroundColor: tag.color,
                                      color: getTagTextColor(tag.color),
                                      borderColor: 'rgba(255,255,255,0.22)',
                                    }}
                                  >
                                    {tag.label}
                                  </button>
                                )) : (
                                  <p className="text-sm text-[var(--text-secondary)]">No tags attached yet.</p>
                                )}
                              </div>
                            </div>
                          </section>

                          <section>
                            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">Create Tag</p>
                            <div className={PANEL_CLASS} style={PANEL_STYLE}>
                              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                                <input
                                  value={newTagLabel}
                                  onChange={(event) => setNewTagLabel(event.target.value)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                      event.preventDefault();
                                      createOrAttachTag();
                                    }
                                  }}
                                  className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.58)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] outline-none placeholder:text-[var(--text-secondary)]"
                                  placeholder="New tag"
                                />
                                <button
                                  type="button"
                                  onClick={createOrAttachTag}
                                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.68)] px-3 py-2 text-sm font-bold text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.78)]"
                                >
                                  <Plus size={14} />
                                  Add
                                </button>
                              </div>

                              <div className="mt-4 flex flex-wrap gap-2">
                                {TAG_COLORS.map((color) => (
                                  <button
                                    key={color}
                                    type="button"
                                    onClick={() => setNewTagColor(color)}
                                    className={[
                                      'h-7 w-7 rounded-full border-2 transition',
                                      newTagColor === color
                                        ? 'scale-110 border-[var(--text-primary)]'
                                        : 'border-white/35 hover:scale-105',
                                    ].join(' ')}
                                    style={{ backgroundColor: color }}
                                    aria-label={`Select color ${color}`}
                                  />
                                ))}
                              </div>
                            </div>
                          </section>

                          {selectableTags.length > 0 ? (
                            <section>
                              <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">Available Tags</p>
                              <div className={PANEL_CLASS} style={PANEL_STYLE}>
                                <div className="flex flex-wrap gap-2">
                                  {selectableTags.map((tag) => (
                                    <button
                                      key={tag.id}
                                      type="button"
                                      onClick={() => setTags((currentTags) => [...currentTags, tag])}
                                      className="rounded-full border px-3 py-1 text-xs font-bold transition hover:opacity-85"
                                      style={{
                                        backgroundColor: tag.color,
                                        color: getTagTextColor(tag.color),
                                        borderColor: 'rgba(255,255,255,0.22)',
                                      }}
                                    >
                                      {tag.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </section>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 border-t border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] px-5 py-4">
                        <button
                          type="button"
                          onClick={() => setIsTagsModalOpen(false)}
                          className="rounded-xl px-4 py-2 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                        >
                          Done
                        </button>
                      </div>
                    </motion.div>
                  </>
                ) : null}
              </AnimatePresence>

              <AlertModal
                isOpen={timeEntryToDelete !== null}
                onClose={() => setTimeEntryToDelete(null)}
                onConfirm={async () => {
                  if (!timeEntryToDelete) {
                    return;
                  }

                  try {
                    await onDeleteTimeEntry(timeEntryToDelete.id);
                  } catch (error) {
                    console.error('Error deleting tracked time entry', error);
                  } finally {
                    setTimeEntryToDelete(null);
                  }
                }}
                title="Delete tracked time?"
                description={timeEntryToDelete
                  ? `This will permanently remove the entry started at ${new Date(timeEntryToDelete.started_at).toLocaleString()}. The task's tracked total will be recalculated.`
                  : 'This will permanently remove the tracked time entry.'}
                confirmLabel="Delete"
                cancelLabel="Cancel"
                variant="danger"
                Icon={Trash2}
              />
            </motion.section>
          </div>
        </WorkspaceOverlayLayerProvider>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
};

export const TaskDetailsModal: React.FC<TaskDetailsModalProps> = (props) => {
  const { task } = props;

  if (!task) {
    return null;
  }

  return (
    <TaskDetailsModalContent
      key={`${task.id}:${task.updated_at}:${task.workflow_id}:${task.current_state_id}`}
      {...props}
      task={task}
    />
  );
};
