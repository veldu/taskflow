import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, ChevronDown, Clock3, Timer, Trash2, X } from 'lucide-react';
import { DatePickerPopover } from '../../components/ui/DatePickerPopover';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import type { CalendarWidgetConfig, TaskEntity } from '../../types/widget';
import type {
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import { getCalendarRange, formatLocalDateKey, formatLocalDateTime } from './calendarUtils';
import { fromDateTimeLocal, toDateInput, toDateTimeLocal } from './calendarHelpers';
import type { CalendarEditorState } from './calendarTypes';
import { EVENT_TYPE_OPTIONS, getEventTypeDropdownOptions, resolveEventTypeId } from './calendarEventPresentation';
import { WorkspaceOverlayLayerProvider } from '../workspace/WorkspaceOverlayScaleContext';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';

type CalendarEditorModalProps = {
  activeWorkspaceId: string | null;
  calendarConfig: CalendarWidgetConfig;
  editorState: CalendarEditorState;
  visibleTasks: TaskEntity[];
  onClose: () => void;
  onRefreshVisibleRange: (range: { from: string; to: string }) => Promise<void>;
  createEvent: (
    workspaceId: string,
    payload: Omit<EventEntity, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>,
  ) => Promise<EventEntity>;
  updateEvent: (
    workspaceId: string,
    eventId: string,
    payload: Partial<Omit<EventEntity, 'id' | 'workspace_id' | 'created_at' | 'updated_at'>>,
  ) => Promise<EventEntity>;
  deleteEvent: (workspaceId: string, eventId: string) => Promise<void>;
  createScheduleBlock: (
    workspaceId: string,
    payload: {
      taskId: string;
      starts_at: string;
      ends_at: string;
      all_day: boolean;
      status: 'planned' | 'cancelled' | 'completed';
      source: 'manual' | 'ai' | 'drag_drop';
    },
  ) => Promise<TaskScheduleBlockEntity>;
  updateScheduleBlock: (
    workspaceId: string,
    blockId: string,
    payload: Partial<{
      starts_at: string;
      ends_at: string;
      all_day: boolean;
      status: 'planned' | 'cancelled' | 'completed';
      source: 'manual' | 'ai' | 'drag_drop';
    }>,
  ) => Promise<TaskScheduleBlockEntity>;
  deleteScheduleBlock: (workspaceId: string, blockId: string) => Promise<void>;
  createTimeEntry: (
    workspaceId: string,
    payload: {
      taskId: string;
      started_at: string;
      ended_at?: string | null;
      source: 'tracker' | 'manual';
      notes?: string;
      metadata?: Record<string, unknown>;
    },
  ) => Promise<TaskTimeEntryEntity>;
  updateTimeEntry: (
    workspaceId: string,
    entryId: string,
    payload: {
      started_at?: string;
      ended_at?: string | null;
      source?: 'tracker' | 'manual';
      notes?: string;
      metadata?: Record<string, unknown>;
    },
  ) => Promise<TaskTimeEntryEntity>;
  deleteTimeEntry: (workspaceId: string, entryId: string) => Promise<void>;
};

type CalendarEditorModalContentProps = Omit<CalendarEditorModalProps, 'activeWorkspaceId' | 'editorState'> & {
  activeWorkspaceId: string;
  editorState: Exclude<CalendarEditorState, null>;
};

const getCalendarEditorKey = (editorState: Exclude<CalendarEditorState, null>): string => {
  if (editorState.mode === 'create') {
    return `create:${editorState.itemType}:${editorState.startsAt}:${editorState.endsAt}:${editorState.taskId}:${editorState.title}`;
  }

  if (editorState.itemType === 'event') {
    return `edit:event:${editorState.event?.id ?? 'unknown'}`;
  }

  if (editorState.itemType === 'block') {
    return `edit:block:${editorState.block?.id ?? 'unknown'}`;
  }

  return `edit:time_entry:${editorState.entry?.id ?? 'unknown'}`;
};

const FIELD_LABEL_CLASS = 'text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]';
const FIELD_SURFACE_STYLE = {
  borderColor: 'var(--border-color)',
  background: 'var(--bg-surface)',
} as const;

const INLINE_TRIGGER_CLASS = 'min-h-[2.4rem] rounded-full border px-3.5 py-1.5 transition-[border-color,background-color,color] hover:brightness-100';
const INLINE_TRIGGER_STYLE = {
  background: 'var(--bg-surface)',
  borderColor: 'var(--border-color)',
  color: 'var(--text-primary)',
} as const;

const CalendarEditorModalContent = ({
  activeWorkspaceId,
  calendarConfig,
  editorState,
  visibleTasks,
  onClose,
  onRefreshVisibleRange,
  createEvent,
  updateEvent,
  deleteEvent,
  createScheduleBlock,
  updateScheduleBlock,
  deleteScheduleBlock,
  createTimeEntry,
  updateTimeEntry,
  deleteTimeEntry,
}: CalendarEditorModalContentProps) => {
  const isCreate = editorState.mode === 'create';
  const itemType = editorState.itemType;
  const eventToEdit = !isCreate && itemType === 'event' ? editorState.event ?? null : null;
  const blockToEdit = !isCreate && itemType === 'block' ? editorState.block ?? null : null;
  const entryToEdit = !isCreate && itemType === 'time_entry' ? editorState.entry ?? null : null;
  const startsAt = isCreate
    ? editorState.startsAt
    : itemType === 'event'
      ? eventToEdit?.starts_at ?? formatLocalDateTime(new Date())
      : itemType === 'block'
        ? blockToEdit?.starts_at ?? formatLocalDateTime(new Date())
        : entryToEdit?.started_at ?? formatLocalDateTime(new Date());
  const endsAt = isCreate
    ? editorState.endsAt
    : itemType === 'event'
      ? eventToEdit?.ends_at ?? formatLocalDateTime(new Date())
      : itemType === 'block'
        ? blockToEdit?.ends_at ?? formatLocalDateTime(new Date())
        : entryToEdit?.ended_at ?? formatLocalDateTime(new Date());
  const allDay = isCreate
    ? editorState.allDay
    : itemType === 'event'
      ? eventToEdit?.all_day ?? false
      : itemType === 'block'
        ? blockToEdit?.all_day ?? false
        : false;

  const toAllDayDateInput = (value: string): string => formatLocalDateKey(new Date(value));
  const buildAllDayRange = (dateValue: string): { startsAt: string; endsAt: string } => {
    const day = new Date(`${dateValue}T00:00:00`);
    const end = new Date(day);
    end.setHours(23, 59, 0, 0);
    return {
      startsAt: formatLocalDateTime(day),
      endsAt: formatLocalDateTime(end),
    };
  };
  const addOneHourToDateTimeLocal = (value: string): string => {
    const next = new Date(fromDateTimeLocal(value));
    next.setHours(next.getHours() + 1);
    return toDateTimeLocal(formatLocalDateTime(next));
  };
  const ensureEndAfterStart = (startValue: string, endValue: string): string => {
    if (new Date(fromDateTimeLocal(endValue)) > new Date(fromDateTimeLocal(startValue))) {
      return endValue;
    }
    return addOneHourToDateTimeLocal(startValue);
  };

  const [draftTitle, setDraftTitle] = useState(isCreate ? editorState.title : eventToEdit?.title ?? '');
  const [draftTaskId, setDraftTaskId] = useState(
    isCreate
      ? editorState.taskId
      : itemType === 'block'
        ? blockToEdit?.task_id ?? ''
        : itemType === 'time_entry'
          ? entryToEdit?.task_id ?? ''
          : '',
  );
  const [draftAllDay, setDraftAllDay] = useState(allDay);
  const [draftDate, setDraftDate] = useState(toAllDayDateInput(startsAt));
  const [draftStart, setDraftStart] = useState(toDateTimeLocal(startsAt));
  const [draftEnd, setDraftEnd] = useState(toDateTimeLocal(endsAt));
  const [draftEventTypeId, setDraftEventTypeId] = useState(resolveEventTypeId(eventToEdit));
  const modalTitle = isCreate ? 'Create item' : 'Edit item';
  const modalDescription = itemType === 'event'
    ? 'Calendar event'
    : itemType === 'block'
      ? 'Planned task block'
      : 'Tracked work entry';
  const canSave = itemType === 'event' || Boolean(draftTaskId);
  const itemMeta = itemType === 'event'
    ? { label: 'Event', icon: CalendarDays }
    : itemType === 'block'
      ? { label: 'Planned', icon: Clock3 }
      : { label: 'Tracked', icon: Timer };
  const eventTypeOptions = getEventTypeDropdownOptions();
  const selectedEventTypeOption = eventTypeOptions.find((option) => option.id === draftEventTypeId) ?? eventTypeOptions[0];
  const selectedEventTypeConfig = EVENT_TYPE_OPTIONS.find((option) => option.id === draftEventTypeId) ?? EVENT_TYPE_OPTIONS[0];
  const taskOptions = useMemo<DropdownSelectItem[]>(() => {
    const options = visibleTasks.map((task) => ({
      id: task.id,
      label: task.title.trim() || 'Untitled task',
      description: task.due_date ? `Deadline ${new Date(task.due_date).toLocaleDateString()}` : undefined,
      keywords: [
        task.title,
        task.description,
        ...(task.tags.map((tag) => tag.label)),
      ],
    }));

    if (!draftTaskId || options.some((option) => option.id === draftTaskId)) {
      return options;
    }

    return [
      {
        id: draftTaskId,
        label: blockToEdit?.task_title ?? entryToEdit?.task_title ?? 'Selected task',
        description: 'Current task',
      },
      ...options,
    ];
  }, [blockToEdit?.task_title, draftTaskId, entryToEdit?.task_title, visibleTasks]);

  const refreshCurrentRange = async () => {
    const range = getCalendarRange(calendarConfig.view, calendarConfig.focusDate);
    await onRefreshVisibleRange(range);
  };

  const handleDelete = async () => {
    if (itemType === 'event' && eventToEdit) {
      await deleteEvent(activeWorkspaceId, eventToEdit.id);
    } else if (itemType === 'block' && blockToEdit) {
      await deleteScheduleBlock(activeWorkspaceId, blockToEdit.id);
    } else if (itemType === 'time_entry' && entryToEdit) {
      await deleteTimeEntry(activeWorkspaceId, entryToEdit.id);
    }

    onClose();
    await refreshCurrentRange();
  };

  const handleSave = async () => {
    const usesAllDayDate = itemType !== 'time_entry' && draftAllDay;
    const normalizedEnd = itemType === 'time_entry' ? draftEnd : ensureEndAfterStart(draftStart, draftEnd);
    const startsAtValue = usesAllDayDate
      ? buildAllDayRange(draftDate).startsAt
      : fromDateTimeLocal(draftStart);
    const endsAtValue = usesAllDayDate
      ? buildAllDayRange(draftDate).endsAt
      : fromDateTimeLocal(normalizedEnd);

    if (isCreate) {
      if (itemType === 'event') {
        await createEvent(activeWorkspaceId, {
          title: draftTitle.trim() || 'New event',
          description: '',
          starts_at: startsAtValue,
          ends_at: endsAtValue,
          all_day: draftAllDay,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          color: selectedEventTypeConfig.color,
          location: null,
          status: selectedEventTypeConfig.status,
        });
      } else if (itemType === 'block') {
        await createScheduleBlock(activeWorkspaceId, {
          taskId: draftTaskId,
          starts_at: startsAtValue,
          ends_at: endsAtValue,
          all_day: draftAllDay,
          status: 'planned',
          source: 'manual',
        });
      } else {
        await createTimeEntry(activeWorkspaceId, {
          taskId: draftTaskId,
          started_at: startsAtValue,
          ended_at: endsAtValue,
          source: 'manual',
          notes: '',
          metadata: {},
        });
      }
    } else if (itemType === 'event' && eventToEdit) {
      await updateEvent(activeWorkspaceId, eventToEdit.id, {
        starts_at: startsAtValue,
        ends_at: endsAtValue,
        all_day: draftAllDay,
        color: selectedEventTypeConfig.color,
        status: selectedEventTypeConfig.status,
      });
    } else if (itemType === 'block' && blockToEdit) {
      await updateScheduleBlock(activeWorkspaceId, blockToEdit.id, {
        starts_at: startsAtValue,
        ends_at: endsAtValue,
        all_day: draftAllDay,
      });
    } else if (itemType === 'time_entry' && entryToEdit) {
      await updateTimeEntry(activeWorkspaceId, entryToEdit.id, {
        started_at: startsAtValue,
        ended_at: endsAtValue,
      });
    }

    onClose();
    await refreshCurrentRange();
  };

  if (typeof document === 'undefined') {
    return null;
  }

  const ItemMetaIcon = itemMeta.icon;

  return createPortal(
    <AnimatePresence>
      <WorkspaceOverlayLayerProvider zIndex={1200}>
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        >
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/28 backdrop-blur-[16px]"
            style={{
              backdropFilter: 'blur(16px) saturate(1.02)',
              WebkitBackdropFilter: 'blur(16px) saturate(1.02)',
            }}
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            onClick={onClose}
          />

          <motion.section
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="relative z-10 flex max-h-[calc(100vh-2.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border shadow-[0_48px_140px_-32px_rgba(0,0,0,0.44)]"
            style={{
              borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)',
              background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)',
            }}
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-5 top-5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-transparent bg-transparent text-[var(--text-secondary)] transition-[background-color,color] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] sm:right-6 sm:top-6"
              aria-label="Close"
            >
              <X size={18} />
            </button>

            <div className="min-h-0 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
              <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5">
                <header className="w-full">
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                    {modalTitle}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {itemType === 'event' ? (
                      <DropdownSelect
                        menuTitle="Event type"
                        items={eventTypeOptions}
                        selectedId={draftEventTypeId}
                        onSelect={(value) => {
                          if (value) {
                            setDraftEventTypeId(value);
                          }
                        }}
                        clearable={false}
                        triggerClassName={INLINE_TRIGGER_CLASS}
                        triggerStyle={INLINE_TRIGGER_STYLE}
                        renderTriggerContent={({ isOpen, selectedItem }) => (
                          <div className="flex min-w-0 items-center justify-between gap-3 leading-none">
                            <div className="min-w-0 flex flex-1 items-center justify-center gap-2.5">
                              {selectedItem?.icon ? (
                                <span className="inline-flex shrink-0 items-center justify-center text-[var(--text-primary)]">
                                  {selectedItem.icon}
                                </span>
                              ) : (
                                <CalendarDays size={14} className="text-[var(--text-secondary)]" />
                              )}
                              <span className="inline-flex min-w-0 items-center truncate align-middle leading-none">
                                <span className="text-sm font-medium leading-none text-[var(--text-primary)]">
                                  {selectedItem?.label ?? selectedEventTypeOption.label}
                                </span>
                              </span>
                            </div>
                            <ChevronDown
                              size={14}
                              className={`shrink-0 text-[var(--text-secondary)] transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            />
                          </div>
                        )}
                      />
                    ) : (
                      <div
                        className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5"
                        style={FIELD_SURFACE_STYLE}
                      >
                        <ItemMetaIcon size={14} className="text-[var(--text-secondary)]" />
                        <span className="text-sm font-medium text-[var(--text-primary)]">{itemMeta.label}</span>
                      </div>
                    )}
                    {itemType !== 'time_entry' ? (
                      <label
                        className="inline-flex min-h-[2.4rem] items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium text-[var(--text-primary)]"
                        style={FIELD_SURFACE_STYLE}
                        htmlFor="calendar-editor-all-day"
                      >
                        <input
                          type="checkbox"
                          checked={draftAllDay}
                          onChange={(event) => {
                            const nextAllDay = event.target.checked;
                            setDraftAllDay(nextAllDay);
                            if (nextAllDay) {
                              setDraftDate(toAllDayDateInput(draftStart));
                              return;
                            }
                            const nextStart = `${draftDate || toAllDayDateInput(startsAt)}T09:00`;
                            setDraftStart(nextStart);
                            setDraftEnd(addOneHourToDateTimeLocal(nextStart));
                          }}
                          id="calendar-editor-all-day"
                          className="h-4 w-4 rounded border-[var(--border-color)] bg-transparent accent-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),1)]"
                        />
                        <span>All day</span>
                      </label>
                    ) : null}
                  </div>
                  <p className="mt-4 text-sm text-[var(--text-secondary)]">
                    {modalDescription}
                  </p>
                </header>

                <section
                  className="overflow-hidden rounded-[1.35rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  style={FIELD_SURFACE_STYLE}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {itemType === 'event' ? (
                      <label className="space-y-2 sm:col-span-2">
                        <span className={FIELD_LABEL_CLASS}>Title</span>
                        <div
                          className="rounded-full border px-4 py-3"
                          style={FIELD_SURFACE_STYLE}
                        >
                          <input
                            value={draftTitle}
                            onChange={(event) => setDraftTitle(event.target.value)}
                            className="w-full border-0 bg-transparent p-0 text-sm font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                            placeholder="New event"
                          />
                        </div>
                      </label>
                    ) : null}

                    {itemType !== 'event' ? (
                      <div className="space-y-2 sm:col-span-2">
                        <span className={FIELD_LABEL_CLASS}>Task</span>
                        <DropdownSelect
                          menuTitle="Task"
                          items={taskOptions}
                          selectedId={draftTaskId}
                          onSelect={(value) => {
                            if (value) {
                              setDraftTaskId(value);
                            }
                          }}
                          searchable
                          searchPlaceholder="Search tasks..."
                          emptyLabel="Select task"
                          clearable={false}
                          disabled={!isCreate}
                          triggerClassName="w-full min-h-[3rem] justify-start rounded-full border px-4 py-3 text-sm font-medium"
                          triggerStyle={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)' }}
                          renderTriggerContent={({ isOpen, selectedItem }) => (
                            <div className="flex min-w-0 flex-1 items-center justify-between gap-3 leading-none">
                              <span className="min-w-0 truncate text-sm font-medium text-[var(--text-primary)]">
                                {selectedItem?.label ?? 'Select task'}
                              </span>
                              <ChevronDown
                                size={14}
                                className={`shrink-0 text-[var(--text-secondary)] transition-transform ${isOpen ? 'rotate-180' : ''}`}
                              />
                            </div>
                          )}
                        />
                      </div>
                    ) : null}

                    {itemType !== 'time_entry' && draftAllDay ? (
                      <label className="space-y-2 sm:col-span-2">
                        <span className={FIELD_LABEL_CLASS}>Date</span>
                        <DatePickerPopover
                          value={draftDate || toDateInput(startsAt)}
                          onChange={setDraftDate}
                          mode="date"
                          placeholder="Select date"
                          triggerClassName="w-full min-h-[3rem] justify-start rounded-full border px-4 py-3 text-sm font-medium"
                        />
                      </label>
                    ) : (
                      <>
                        <label className="space-y-2">
                          <span className={FIELD_LABEL_CLASS}>Starts</span>
                          <DatePickerPopover
                            value={draftStart}
                            onChange={(nextStart) => {
                              setDraftStart(nextStart);
                              setDraftEnd(addOneHourToDateTimeLocal(nextStart));
                            }}
                            mode="datetime"
                            placeholder="Select start"
                            triggerClassName="w-full min-h-[3rem] justify-start rounded-full border px-4 py-3 text-sm font-medium"
                          />
                        </label>

                        {itemType !== 'time_entry' || isCreate || editorState.entry?.ended_at ? (
                          <label className="space-y-2">
                            <span className={FIELD_LABEL_CLASS}>Ends</span>
                            <DatePickerPopover
                              value={ensureEndAfterStart(draftStart, draftEnd)}
                              onChange={(nextEnd) => setDraftEnd(ensureEndAfterStart(draftStart, nextEnd))}
                              mode="datetime"
                              placeholder="Select end"
                              triggerClassName="w-full min-h-[3rem] justify-start rounded-full border px-4 py-3 text-sm font-medium"
                            />
                          </label>
                        ) : null}
                      </>
                    )}
                  </div>
                </section>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[rgba(255,255,255,0.08)] px-5 py-4 sm:px-8">
              {!isCreate ? (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-500/25 px-4 py-2 text-sm font-bold text-red-200 transition hover:bg-red-500/10"
                >
                  <Trash2 size={14} />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-4 py-2 text-sm font-bold text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canSave}
                  onClick={() => void handleSave()}
                  className="rounded-full border px-4 py-2.5 text-[13px] font-bold text-[var(--text-primary)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.7)',
                    borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.84)',
                    boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.62)',
                  }}
                >
                  {isCreate ? 'Create item' : 'Save changes'}
                </button>
              </div>
            </div>
          </motion.section>
        </div>
      </WorkspaceOverlayLayerProvider>
    </AnimatePresence>,
    document.body,
  );
};

export const CalendarEditorModal = (props: CalendarEditorModalProps) => {
  const { activeWorkspaceId, editorState } = props;

  if (!editorState || !activeWorkspaceId) {
    return null;
  }

  return (
    <CalendarEditorModalContent
      key={getCalendarEditorKey(editorState)}
      {...props}
      activeWorkspaceId={activeWorkspaceId}
      editorState={editorState}
    />
  );
};
