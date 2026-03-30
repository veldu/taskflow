import type { CalendarWidgetConfig, TaskEntity } from '../../types/widget';
import type {
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
} from '../../types/temporal';
import { getCalendarRange, formatLocalDateTime } from './calendarUtils';
import { fromDateTimeLocal, toDateTimeLocal } from './calendarHelpers';
import type { CalendarEditorState } from './calendarTypes';

type CalendarEditorModalProps = {
  activeWorkspaceId: string | null;
  calendarConfig: CalendarWidgetConfig;
  editorState: CalendarEditorState;
  visibleTasks: TaskEntity[];
  onClose: () => void;
  onEditorStateChange: (state: Exclude<CalendarEditorState, null>) => void;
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

export const CalendarEditorModal = ({
  activeWorkspaceId,
  calendarConfig,
  editorState,
  visibleTasks,
  onClose,
  onEditorStateChange,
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
}: CalendarEditorModalProps) => {
  if (!editorState || !activeWorkspaceId) {
    return null;
  }

  const isCreate = editorState.mode === 'create';
  const itemType = editorState.itemType;
  const startsAt = isCreate
    ? editorState.startsAt
    : editorState.itemType === 'event'
      ? editorState.event?.starts_at ?? formatLocalDateTime(new Date())
      : editorState.itemType === 'block'
        ? editorState.block?.starts_at ?? formatLocalDateTime(new Date())
        : editorState.entry?.started_at ?? formatLocalDateTime(new Date());
  const endsAt = isCreate
    ? editorState.endsAt
    : editorState.itemType === 'event'
      ? editorState.event?.ends_at ?? formatLocalDateTime(new Date())
      : editorState.itemType === 'block'
        ? editorState.block?.ends_at ?? formatLocalDateTime(new Date())
        : editorState.entry?.ended_at ?? formatLocalDateTime(new Date());
  const allDay = isCreate
    ? editorState.allDay
    : editorState.itemType === 'event'
      ? editorState.event?.all_day ?? false
      : editorState.itemType === 'block'
        ? editorState.block?.all_day ?? false
        : false;

  const refreshCurrentRange = async () => {
    const range = getCalendarRange(calendarConfig.view, calendarConfig.focusDate);
    await onRefreshVisibleRange(range);
  };

  const handleDelete = async () => {
    if (itemType === 'event' && editorState.event) {
      await deleteEvent(activeWorkspaceId, editorState.event.id);
    } else if (itemType === 'block' && editorState.block) {
      await deleteScheduleBlock(activeWorkspaceId, editorState.block.id);
    } else if (itemType === 'time_entry' && editorState.entry) {
      await deleteTimeEntry(activeWorkspaceId, editorState.entry.id);
    }

    onClose();
    await refreshCurrentRange();
  };

  const handleSave = async () => {
    const startInput = document.getElementById('calendar-editor-start') as HTMLInputElement | null;
    const endInput = document.getElementById('calendar-editor-end') as HTMLInputElement | null;
    const allDayInput = document.getElementById('calendar-editor-all-day') as HTMLInputElement | null;
    const startsAtValue = startInput?.value ? fromDateTimeLocal(startInput.value) : startsAt;
    const endsAtValue = endInput?.value ? fromDateTimeLocal(endInput.value) : endsAt;

    if (isCreate) {
      if (itemType === 'event') {
        await createEvent(activeWorkspaceId, {
          title: editorState.title.trim() || 'New event',
          description: '',
          starts_at: startsAtValue,
          ends_at: endsAtValue,
          all_day: allDayInput?.checked ?? false,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          color: null,
          location: null,
          status: 'confirmed',
        });
      } else if (itemType === 'block') {
        await createScheduleBlock(activeWorkspaceId, {
          taskId: editorState.taskId,
          starts_at: startsAtValue,
          ends_at: endsAtValue,
          all_day: allDayInput?.checked ?? false,
          status: 'planned',
          source: 'manual',
        });
      } else {
        await createTimeEntry(activeWorkspaceId, {
          taskId: editorState.taskId,
          started_at: startsAtValue,
          ended_at: endsAtValue,
          source: 'manual',
          notes: '',
          metadata: {},
        });
      }
    } else if (itemType === 'event' && editorState.event) {
      await updateEvent(activeWorkspaceId, editorState.event.id, {
        starts_at: startsAtValue,
        ends_at: endsAtValue,
        all_day: allDayInput?.checked ?? false,
      });
    } else if (itemType === 'block' && editorState.block) {
      await updateScheduleBlock(activeWorkspaceId, editorState.block.id, {
        starts_at: startsAtValue,
        ends_at: endsAtValue,
        all_day: allDayInput?.checked ?? false,
      });
    } else if (itemType === 'time_entry' && editorState.entry) {
      await updateTimeEntry(activeWorkspaceId, editorState.entry.id, {
        started_at: startsAtValue,
        ended_at: endsAtValue,
      });
    }

    onClose();
    await refreshCurrentRange();
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div
        className="w-full max-w-xl rounded-[1.8rem] border p-5 shadow-[0_30px_90px_rgba(0,0,0,0.45)]"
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
                defaultValue={isCreate ? editorState.title : editorState.event?.title ?? ''}
                onChange={(event) => {
                  if (isCreate) {
                    onEditorStateChange({ ...editorState, title: event.target.value });
                  }
                }}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>
          ) : null}

          {itemType !== 'event' ? (
            <label className="space-y-2 sm:col-span-2">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Task</span>
              <select
                defaultValue={isCreate ? editorState.taskId : itemType === 'block' ? editorState.block?.task_id : editorState.entry?.task_id}
                onChange={(event) => {
                  if (isCreate && (editorState.itemType === 'block' || editorState.itemType === 'time_entry')) {
                    onEditorStateChange({ ...editorState, taskId: event.target.value });
                  }
                }}
                disabled={!isCreate}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {visibleTasks.map((task) => (
                  <option key={task.id} value={task.id}>{task.title}</option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="space-y-2">
            <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Starts</span>
            <input
              type="datetime-local"
              id="calendar-editor-start"
              defaultValue={toDateTimeLocal(startsAt)}
              className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </label>

          {itemType !== 'time_entry' || isCreate || editorState.entry?.ended_at ? (
            <label className="space-y-2">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Ends</span>
              <input
                type="datetime-local"
                id="calendar-editor-end"
                defaultValue={toDateTimeLocal(endsAt)}
                className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>
          ) : null}

          {itemType !== 'time_entry' ? (
            <label className="flex items-center gap-3 sm:col-span-2">
              <input
                type="checkbox"
                defaultChecked={allDay}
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
