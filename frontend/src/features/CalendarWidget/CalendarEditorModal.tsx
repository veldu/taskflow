import { useState } from 'react';
import type { CalendarWidgetConfig, TaskEntity } from '../../types/widget';
import type {
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import { getCalendarRange, formatLocalDateKey, formatLocalDateTime } from './calendarUtils';
import { fromDateTimeLocal, toDateInput, toDateTimeLocal } from './calendarHelpers';
import type { CalendarEditorState } from './calendarTypes';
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
          color: null,
          location: null,
          status: 'confirmed',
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

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
    >
      <div
        className="w-full max-w-xl rounded-[1.8rem] border p-5 shadow-[0_30px_90px_rgba(0,0,0,0.45)]"
        {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-[var(--text-primary)]">
              {isCreate ? 'Create item' : 'Edit item'}
            </h3>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {itemType === 'event' ? 'Calendar event' : itemType === 'block' ? 'Planned task block' : 'Tracked work entry'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-2 text-sm text-[var(--text-secondary)]"
          >
            Close
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {itemType === 'event' ? (
            <label className="space-y-2 sm:col-span-2">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Title</span>
              <input
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>
          ) : null}

          {itemType !== 'event' ? (
            <label className="space-y-2 sm:col-span-2">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Task</span>
              <select
                value={draftTaskId}
                onChange={(event) => setDraftTaskId(event.target.value)}
                disabled={!isCreate}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {visibleTasks.map((task) => (
                  <option key={task.id} value={task.id}>{task.title}</option>
                ))}
              </select>
            </label>
          ) : null}

          {itemType !== 'time_entry' && draftAllDay ? (
            <label className="space-y-2 sm:col-span-2">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Date</span>
              <input
                type="date"
                id="calendar-editor-date"
                value={draftDate || toDateInput(startsAt)}
                onChange={(event) => setDraftDate(event.target.value)}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>
          ) : (
            <>
              <label className="space-y-2">
                <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Starts</span>
                <input
                  type="datetime-local"
                  id="calendar-editor-start"
                  value={draftStart}
                  onChange={(event) => {
                    const nextStart = event.target.value;
                    setDraftStart(nextStart);
                    setDraftEnd(addOneHourToDateTimeLocal(nextStart));
                  }}
                  className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </label>

              {itemType !== 'time_entry' || isCreate || editorState.entry?.ended_at ? (
                <label className="space-y-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Ends</span>
                  <input
                    type="datetime-local"
                    id="calendar-editor-end"
                    value={ensureEndAfterStart(draftStart, draftEnd)}
                    min={draftStart}
                    onChange={(event) => setDraftEnd(ensureEndAfterStart(draftStart, event.target.value))}
                    className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </label>
              ) : null}
            </>
          )}

          {itemType !== 'time_entry' ? (
            <label className="flex items-center gap-3 sm:col-span-2">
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
              />
              <span className="text-sm text-[var(--text-primary)]">All day</span>
            </label>
          ) : null}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          {!isCreate ? (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-xl border border-red-500/30 px-4 py-2 text-sm font-bold text-red-300"
            >
              Delete
            </button>
          ) : <span />}

          <button
            type="button"
            onClick={() => void handleSave()}
            className="rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)] px-4 py-2 text-sm font-black text-[var(--text-primary)]"
          >
            Save
          </button>
        </div>
      </div>
    </div>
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
