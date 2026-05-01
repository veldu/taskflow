import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, ChevronDown, Pause, Play, Plus, Timer, Trash2, X } from 'lucide-react';
import { DatePickerPopover } from '../../components/ui/DatePickerPopover';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { AlertModal } from '../../components/ui/AlertModal';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import type { KanbanTaskTag, TaskEntity, TaskWorkflowState } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { InitiativeEntity, TaskTimeEntryEntity } from '../../types/temporal';
import type { WorkflowEntity } from '../../types/workflow';
import { RichTextEditor } from '../../components/editor/RichTextEditor';
import { getTagTextColor } from '../KanbanWidget/kanbanUtils';
import { WorkspaceOverlayLayerProvider } from '../workspace/WorkspaceOverlayScaleContext';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import {
  formatMillisecondsAsClockDuration,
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
  activeTimeEntry: TaskTimeEntryEntity | null;
  availableTags: KanbanTaskTag[];
  preferredInitiativeId?: string | null;
  preferredTaskTypeId?: string | null;
  onClose: () => void;
  onDismissForNavigation: () => void;
  onConsumePreferredInitiative?: () => void;
  onConsumePreferredTaskType?: () => void;
  onOpenEpicCreate: () => void;
  onOpenEpicEdit: (initiativeId: string) => void;
  onOpenTaskTypeManage: () => void;
  onStartTimeTracking: (taskId: string) => Promise<void> | void;
  onPauseTimeTracking: (entryId: string) => Promise<void> | void;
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
  onDeleteAvailableTag: (tag: KanbanTaskTag) => Promise<void> | void;
  onTagCreated: (tag: KanbanTaskTag) => void;
}

type TaskDetailsModalContentProps = Omit<TaskDetailsModalProps, 'task'> & {
  task: TaskEntity;
};

const DEFAULT_TAG_COLOR = '#ef4444';
const FIELD_LABEL_CLASS = 'text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]';
const INLINE_TRIGGER_CLASS = 'min-h-[2.6rem] rounded-full border px-4 py-2 transition-[border-color,background-color,color] hover:brightness-100';
const INLINE_TRIGGER_STYLE = {
  background: 'var(--bg-surface)',
  borderColor: 'var(--border-color)',
  color: 'var(--text-primary)',
} as const;

const formatTimelineTimestamp = (value: string): string => {
  const date = new Date(value);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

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

const formatCompletedTimestamp = (value: string): string | null => {
  const timestamp = parseBackendDateTime(value);
  if (!Number.isFinite(timestamp)) {
    return null;
  }

  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const TaskDetailsModalContent: React.FC<TaskDetailsModalContentProps> = ({
  isOpen,
  task,
  isCreating = false,
  availableTaskTypes,
  availableWorkflows,
  availableInitiatives,
  recentTimeEntries,
  activeTimeEntry,
  availableTags,
  preferredInitiativeId,
  preferredTaskTypeId,
  onClose,
  onDismissForNavigation,
  onConsumePreferredInitiative,
  onConsumePreferredTaskType,
  onOpenEpicCreate,
  onOpenTaskTypeManage,
  onCreate,
  onSave,
  onStartTimeTracking,
  onPauseTimeTracking,
  onDeleteTimeEntry,
  onDeleteAvailableTag,
  onTagCreated,
}) => {
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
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
  const [newTagColor, setNewTagColor] = useState(DEFAULT_TAG_COLOR);
  const [isTagsModalOpen, setIsTagsModalOpen] = useState(false);
  const [timeEntryToDelete, setTimeEntryToDelete] = useState<TaskTimeEntryEntity | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isTimeTrackingChanging, setIsTimeTrackingChanging] = useState(false);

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
      description: `Workflow · ${workflow.states.length} states`,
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
    () => availableInitiatives.map((initiative) => ({
      id: initiative.id,
      label: initiative.title,
      description: `${initiative.completed_task_count}/${initiative.total_task_count} tasks complete`,
    })),
    [availableInitiatives],
  );
  const showsTaskTypeWorkflowMigrationHint = Boolean(
    !isCreating
    && !isWorkflowChangePending
    && selectedTaskType?.default_workflow_id
    && selectedTaskType.default_workflow_id !== task.workflow_id,
  );
  const isTrackingThisTask = !isCreating && activeTimeEntry?.task_id === task.id && !activeTimeEntry.ended_at;
  const activeElapsedMs = isTrackingThisTask
    ? Math.max(0, nowMs - parseBackendDateTime(activeTimeEntry.started_at))
    : 0;
  const activeElapsedMinutes = Math.floor(activeElapsedMs / 60000);
  const displayTrackedMinutes = task.tracked_minutes + activeElapsedMinutes;
  const canSubmit = isCreating ? Boolean(title.trim() && workflowId && effectiveStateId) : true;
  const completedOnLabel = !isCreating && task.completed && task.completed_at
    ? formatCompletedTimestamp(task.completed_at)
    : null;
  const trackedSummary = useMemo(
    () => (isTrackingThisTask
      ? `${formatMinutesAsHoursAndMinutes(task.tracked_minutes)} + ${formatMillisecondsAsClockDuration(activeElapsedMs)}`
      : formatMinutesAsHoursAndMinutes(displayTrackedMinutes)),
    [activeElapsedMs, displayTrackedMinutes, isTrackingThisTask, task.tracked_minutes],
  );

  useEffect(() => {
    if (!isTrackingThisTask) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isTrackingThisTask]);

  const handleTimeTrackingClick = async () => {
    if (isCreating || isTimeTrackingChanging) {
      return;
    }

    setIsTimeTrackingChanging(true);
    try {
      if (isTrackingThisTask && activeTimeEntry) {
        await onPauseTimeTracking(activeTimeEntry.id);
        return;
      }

      await onStartTimeTracking(task.id);
    } finally {
      setIsTimeTrackingChanging(false);
    }
  };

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

  useEffect(() => {
    if (!preferredTaskTypeId) {
      return;
    }

    const preferredType = availableTaskTypes.find((item) => item.id === preferredTaskTypeId);
    if (!preferredType) {
      return;
    }

    setTaskTypeId(preferredType.id);
    onConsumePreferredTaskType?.();
  }, [availableTaskTypes, onConsumePreferredTaskType, preferredTaskTypeId]);

  useEffect(() => {
    const element = titleRef.current;
    if (!element) {
      return;
    }

    element.style.height = '0px';
    element.style.height = `${element.scrollHeight}px`;
  }, [title, isOpen]);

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
    const tagToAdd = existingTag ?? { id: crypto.randomUUID(), label, color: newTagColor };
    setTags((currentTags) => [...currentTags, tagToAdd]);
    if (!existingTag) {
      onTagCreated(tagToAdd);
    }
    setNewTagLabel('');
  };


  const renderInlineSelectContent = (
    label: string,
    selectedItem: DropdownSelectItem | null,
    isOpen: boolean,
    emptyLabel: string,
  ) => (
    <div className="flex min-w-0 items-center justify-between gap-3 leading-none">
      <div className="min-w-0 flex items-center gap-2.5">
        {selectedItem?.icon ? (
          <span className="inline-flex shrink-0 items-center justify-center text-[var(--text-primary)]">
            {selectedItem.icon}
          </span>
        ) : selectedItem?.color ? (
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: selectedItem.color }} />
        ) : null}
        <span className="inline-flex min-w-0 items-center truncate align-middle">
          <span className="mr-1 text-xs leading-none text-[var(--text-secondary)]">{label}:</span>
          <span className="text-sm font-medium leading-none text-[var(--text-primary)]">
            {selectedItem?.label ?? emptyLabel}
          </span>
        </span>
      </div>
      <ChevronDown
        size={14}
        className={`shrink-0 text-[var(--text-secondary)] transition-transform ${isOpen ? 'rotate-180' : ''}`}
      />
    </div>
  );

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
              className="absolute inset-0 bg-black/28 backdrop-blur-[16px]"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              style={{
                backdropFilter: 'blur(16px) saturate(1.02)',
                WebkitBackdropFilter: 'blur(16px) saturate(1.02)',
              }}
              onClick={onClose}
            />
            <motion.section
              role="dialog"
              aria-modal="true"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              className="relative z-10 flex max-h-[82vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border shadow-[0_48px_140px_-32px_rgba(0,0,0,0.44)]"
              style={{
                borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)',
                background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
              }}
            >
              <button
                type="button"
                onClick={onClose}
                className="absolute right-5 top-5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-transparent bg-transparent text-[var(--text-secondary)] transition-[background-color,color] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] sm:right-6 sm:top-6"
                style={{
                  borderColor: 'transparent',
                  background: 'transparent',
                }}
              >
                <X size={18} />
              </button>

              <div className="min-h-0 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
                <div className="mx-auto flex w-full max-w-[860px] flex-col gap-3">
                  <header className="w-full">
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                      {isCreating ? 'Create Task' : 'Task Details'}
                    </p>
                    <textarea
                      ref={titleRef}
                      rows={1}
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      placeholder="Untitled task"
                      className="w-full resize-none overflow-hidden border-0 bg-transparent p-0 pr-12 text-[clamp(1.9rem,4vw,2.45rem)] font-extrabold leading-[1.05] tracking-[-0.045em] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                    />

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <div className="relative z-20">
                        {isWorkflowChangePending ? (
                          <div
                            className="flex min-h-[2.6rem] items-center gap-2.5 rounded-full border px-4 py-2 text-sm leading-none"
                            style={INLINE_TRIGGER_STYLE}
                          >
                            {selectedWorkflowInitialState ? (
                              <>
                                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedWorkflowInitialState.color }} />
                                <span>
                                  <span className="mr-1 text-xs text-[var(--text-secondary)]">State:</span>
                                  <span className="font-medium text-[var(--text-primary)]">{selectedWorkflowInitialState.title}</span>
                                </span>
                              </>
                            ) : (
                              <span className="text-[var(--text-secondary)]">The selected workflow has no available states.</span>
                            )}
                          </div>
                        ) : (
                          <DropdownSelect
                            menuTitle="State"
                            items={transitionOptions}
                            selectedId={effectiveStateId}
                            onSelect={(value) => {
                              if (value) {
                                setStateId(value);
                              }
                            }}
                            emptyLabel="No states available"
                            triggerClassName={INLINE_TRIGGER_CLASS}
                            triggerStyle={INLINE_TRIGGER_STYLE}
                            clearable={false}
                            renderTriggerContent={({ isOpen: isStateOpen, selectedItem }) => renderInlineSelectContent('State', selectedItem, isStateOpen, 'No state')}
                          />
                        )}
                      </div>

                      <div className="relative z-20">
                        <DropdownSelect
                          menuTitle="Workflow"
                          items={workflowOptions}
                          selectedId={workflowId}
                          onSelect={(value) => {
                            if (value) {
                              handleWorkflowChange(value);
                            }
                          }}
                          emptyLabel="No workflows available"
                          triggerClassName={INLINE_TRIGGER_CLASS}
                          triggerStyle={INLINE_TRIGGER_STYLE}
                          clearable={false}
                          renderTriggerContent={({ isOpen: isWorkflowOpen, selectedItem }) => renderInlineSelectContent('Workflow', selectedItem, isWorkflowOpen, 'No workflow')}
                        />
                      </div>

                      <div className="relative z-10">
                        <DropdownSelect
                          menuTitle="Epic"
                          items={initiativeOptions}
                          selectedId={initiativeId}
                          onSelect={(value) => {
                            setInitiativeId(value ?? '');
                          }}
                          emptyLabel="No epic"
                          triggerClassName={INLINE_TRIGGER_CLASS}
                          triggerStyle={INLINE_TRIGGER_STYLE}
                          clearable
                          footerAction={{
                            label: '+ Create new epic',
                            onClick: onOpenEpicCreate,
                          }}
                          renderTriggerContent={({ isOpen: isEpicOpen, selectedItem }) => renderInlineSelectContent('Epic', selectedItem, isEpicOpen, 'No epic')}
                        />
                      </div>

                      <div className="relative z-20">
                        <DropdownSelect
                          menuTitle="Task Type"
                          items={taskTypeOptions}
                          selectedId={taskTypeId}
                          onSelect={(value) => {
                            if (value) {
                              setTaskTypeId(value);
                            }
                          }}
                          emptyLabel="No types available"
                          triggerClassName={INLINE_TRIGGER_CLASS}
                          triggerStyle={INLINE_TRIGGER_STYLE}
                          clearable={false}
                          footerAction={{
                            label: '+ Manage task types',
                            onClick: onOpenTaskTypeManage,
                          }}
                          renderTriggerContent={({ isOpen: isTypeOpen, selectedItem }) => renderInlineSelectContent('Type', selectedItem, isTypeOpen, 'No type')}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[var(--text-secondary)]">Tags:</span>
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
                          title="Remove tag"
                        >
                          {tag.label}
                        </button>
                      )) : null}
                      <button
                        type="button"
                        onClick={() => setIsTagsModalOpen(true)}
                        className="rounded-full border border-dashed border-[rgba(255,255,255,0.18)] px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)] transition hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.35)] hover:text-[var(--text-primary)]"
                      >
                        + Add tag
                      </button>
                    </div>

                    {isWorkflowChangePending ? (
                      <div
                        className="mt-2 rounded-2xl border px-4 py-3 text-sm text-[var(--text-secondary)]"
                        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface-hover)' }}
                      >
                        Saving will move the task into the selected workflow and place it in the initial state of that workflow.
                      </div>
                    ) : null}

                    {showsTaskTypeWorkflowMigrationHint ? (
                      <div
                        className="mt-2 rounded-2xl border px-4 py-3 text-sm text-[var(--text-secondary)]"
                        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface-hover)' }}
                      >
                        Saving with this type will move the task into that type&apos;s default workflow and place it in the initial state of that workflow.
                      </div>
                    ) : null}
                  </header>

                  <section>
                    <div
                      className="min-h-[18rem] overflow-hidden rounded-[1.35rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                      style={{
                        borderColor: 'var(--border-color)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <RichTextEditor
                        value={description}
                        onChange={setDescription}
                        placeholder="Add a description..."
                        className="h-[clamp(18rem,34vh,24rem)] min-h-0"
                        onBeforeNavigateToReference={onDismissForNavigation}
                      />
                    </div>
                  </section>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--text-primary)]">
                      <div className="flex items-center gap-2.5">
                        <DatePickerPopover
                          value={dueDate}
                          onChange={setDueDate}
                          mode="date"
                          placeholder="No deadline"
                        />
                        {dueDate ? (
                          <button
                            type="button"
                            onClick={() => setDueDate('')}
                            className="text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                          >
                            Clear
                          </button>
                        ) : null}
                      </div>

                      {completedOnLabel ? (
                        <>
                          <span className="text-[var(--text-secondary)]">|</span>
                          <div className="flex items-center gap-2.5 text-sm text-[var(--text-primary)]">
                            <CheckCircle2 size={15} className="shrink-0 text-green-300" />
                            <span className="text-sm text-[var(--text-secondary)]">Completed on:</span>
                            <span className="text-sm font-semibold text-[var(--text-primary)]">{completedOnLabel}</span>
                          </div>
                        </>
                      ) : null}

                      <span className="text-[var(--text-secondary)]">|</span>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <Timer size={15} className="shrink-0 text-[var(--text-secondary)]" />
                        <span className="text-sm text-[var(--text-secondary)]">Est:</span>
                        <div
                          className="flex items-center gap-2 rounded-full border px-3 py-1.5"
                          style={{
                            borderColor: 'var(--border-color)',
                            background: 'var(--bg-surface)',
                          }}
                        >
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={estimateHours}
                            onChange={(event) => setEstimateHours(event.target.value)}
                            className="w-8 border-0 bg-transparent p-0 text-right text-sm font-semibold text-[var(--text-primary)] outline-none"
                            placeholder="0"
                          />
                          <span className="text-[var(--text-secondary)]">h</span>
                          <input
                            type="number"
                            min="0"
                            step="5"
                            value={estimateMinutes}
                            onChange={(event) => setEstimateMinutes(event.target.value)}
                            className="w-8 border-0 bg-transparent p-0 text-right text-sm font-semibold text-[var(--text-primary)] outline-none"
                            placeholder="0"
                          />
                          <span className="text-[var(--text-secondary)]">m</span>
                        </div>
                      </div>

                      {!isCreating ? (
                        <>
                          <span className="text-[var(--text-secondary)]">|</span>
                          <div className="flex items-center gap-2.5 text-sm text-[var(--text-primary)]">
                            <button
                              type="button"
                              onClick={() => void handleTimeTrackingClick()}
                              disabled={isTimeTrackingChanging}
                              className="inline-flex shrink-0 items-center justify-center text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={isTrackingThisTask ? 'Pause time tracking' : 'Start time tracking'}
                              title={isTrackingThisTask ? 'Pause time tracking' : 'Start time tracking'}
                            >
                              {isTrackingThisTask ? <Pause size={15} /> : <Play size={15} />}
                            </button>
                            <span className="text-sm text-[var(--text-secondary)]">Tracked:</span>
                            <span className="text-sm font-semibold text-[var(--text-primary)]">{trackedSummary}</span>
                          </div>
                        </>
                      ) : null}
                    </div>

                    {!isCreating ? (
                      <div className="space-y-3">

                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className={FIELD_LABEL_CLASS}>Timeline</p>
                          </div>
                        </div>

                        <div className="mt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
                          {recentTimeEntries.length > 0 ? recentTimeEntries.slice(0, 5).map((entry, index, entries) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between gap-3 py-3 text-sm"
                              style={{
                                borderBottom: index < entries.length - 1 ? '1px solid var(--border-color)' : 'none',
                              }}
                            >
                              <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">
                                {formatTimelineTimestamp(entry.started_at)}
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
                          )) : (
                            <p className="py-4 text-sm text-[var(--text-secondary)]">No tracked entries yet.</p>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </section>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[rgba(255,255,255,0.08)] px-5 py-4 sm:px-8">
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
                  className="rounded-full border px-4 py-2.5 text-[13px] font-bold text-[var(--text-primary)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.7)',
                    borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.84)',
                    boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.62)',
                  }}
                >
                  {isCreating ? 'Create task' : 'Save changes'}
                </button>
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
                      className="absolute inset-0 z-20 bg-transparent"
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 12, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 12, scale: 0.98 }}
                      className="absolute inset-0 z-30 flex items-center justify-center p-6"
                    >
                      <div
                        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border shadow-[0_48px_140px_-32px_rgba(0,0,0,0.44)]"
                        style={{
                          borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.44)',
                          background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.93)',
                          backdropFilter: 'none',
                          WebkitBackdropFilter: 'none',
                        }}
                      >
                      <div className="relative flex items-center justify-between gap-4 px-5 py-2.5">
                        <div>
                          <h3 className="text-lg font-black text-[var(--text-primary)]">Manage Tags</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsTagsModalOpen(false)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-transparent bg-transparent text-[var(--text-secondary)] transition-[background-color,color] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="min-h-0 overflow-y-auto px-5 pb-5 pt-1">
                        <div className="space-y-5">
                          <section>
                            <div className="mb-1 flex items-center justify-between gap-3">
                              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">Selected Tags</p>
                              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                                {tags.length} selected
                              </span>
                            </div>
                            <div className="min-h-[2.5rem]">
                              <div className="flex flex-wrap gap-2">
                                {tags.length > 0 ? tags.map((tag) => (
                                  <button
                                    key={tag.id}
                                    type="button"
                                    onClick={() => setTags((currentTags) => currentTags.filter((currentTag) => currentTag.id !== tag.id))}
                                    className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold transition hover:opacity-85"
                                    style={{
                                      backgroundColor: tag.color,
                                      color: getTagTextColor(tag.color),
                                      borderColor: 'rgba(255,255,255,0.22)',
                                    }}
                                  >
                                    <span>{tag.label}</span>
                                    <X size={12} />
                                  </button>
                                )) : (
                                  <p className="text-sm text-[var(--text-secondary)]">No tags attached yet.</p>
                                )}
                              </div>
                            </div>
                          </section>

                          {selectableTags.length > 0 ? (
                            <section>
                              <p className="mb-1 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">Available Tags</p>
                              <div className="flex flex-wrap gap-2">
                                {selectableTags.map((tag) => (
                                  <div
                                    key={tag.id}
                                    className="group relative inline-flex items-center overflow-hidden rounded-full border"
                                    style={{
                                      backgroundColor: tag.color,
                                      color: getTagTextColor(tag.color),
                                      borderColor: 'rgba(255,255,255,0.22)',
                                    }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setTags((currentTags) => [...currentTags, tag])}
                                      className="px-3 py-1 pr-3 text-xs font-bold transition-[opacity,padding] hover:opacity-90 group-hover:pr-8"
                                    >
                                      {tag.label}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { void onDeleteAvailableTag(tag); }}
                                      className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 rounded-full p-1 opacity-0 transition-[opacity,background-color] group-hover:pointer-events-auto group-hover:opacity-100"
                                      aria-label={`Delete tag ${tag.label}`}
                                      title={`Delete tag ${tag.label}`}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </section>
                          ) : null}

                          <section>
                            <p className="mb-1 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">Create Tag</p>
                            <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                              <ColorPickerPopover
                                color={newTagColor}
                                onChange={setNewTagColor}
                                title="Tag color"
                                size="md"
                                className="self-center"
                              />
                              <input
                                value={newTagLabel}
                                onChange={(event) => setNewTagLabel(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault();
                                    createOrAttachTag();
                                  }
                                }}
                                className="rounded-full border px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                                placeholder="New tag"
                              />
                              <button
                                type="button"
                                onClick={createOrAttachTag}
                                className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-transparent bg-[var(--bg-surface-hover)] text-[var(--text-primary)] transition-[background-color,color] hover:bg-[var(--bg-surface)]"
                                aria-label="Create tag"
                                title="Create tag"
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          </section>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 border-t border-[var(--border-color)] px-5 py-4">
                        <button
                          type="button"
                          onClick={() => setIsTagsModalOpen(false)}
                          className="rounded-full border px-4 py-2.5 text-[13px] font-bold text-[var(--text-primary)] transition-colors"
                          style={{
                            background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.7)',
                            borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.84)',
                            boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.62)',
                          }}
                        >
                          Done
                        </button>
                      </div>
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
      key={`${task.id}:${task.workflow_id}:${task.current_state_id}`}
      {...props}
      task={task}
    />
  );
};
