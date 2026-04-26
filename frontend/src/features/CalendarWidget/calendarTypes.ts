import type {
  EventEntity,
  TaskScheduleBlockEntity,
  TaskTimeEntryEntity,
  CalendarView,
} from '../../types/temporal';

export type CalendarEditorState =
  | null
  | {
    mode: 'create';
    itemType: 'event' | 'block' | 'time_entry';
    startsAt: string;
    endsAt: string;
    allDay: boolean;
    taskId: string;
    title: string;
  }
  | {
    mode: 'edit';
    itemType: 'event' | 'block' | 'time_entry';
    event?: EventEntity;
    block?: TaskScheduleBlockEntity;
    entry?: TaskTimeEntryEntity;
  };

export type CalendarDragInteractionState =
  | null
  | {
    pointerId: number;
    itemType: 'event' | 'block' | 'time_entry';
    itemId: string;
    mode: 'move' | 'resize_start' | 'resize_end';
    title: string;
    originalStartsAt: string;
    originalEndsAt: string;
    currentStartsAt: string;
    currentEndsAt: string;
    pointerOffsetMinutes: number;
  };

export type CalendarMovePointerDownPayload = {
  clientX: number;
  clientY: number;
  itemId: string;
  itemType: 'event' | 'block' | 'time_entry';
  pointerOffsetMinutes: number;
};

export type TimedRenderableItem = {
  id: string;
  kind: 'event' | 'block' | 'time_entry';
  startsAt: string;
  endsAt: string;
  title: string;
  color: string;
  item: EventEntity | TaskScheduleBlockEntity | TaskTimeEntryEntity;
};

export type TimedItemLayout = TimedRenderableItem & {
  startMinutes: number;
  endMinutes: number;
  top: number;
  height: number;
  columnIndex: number;
  columnCount: number;
};

export type CalendarViewOption = {
  id: CalendarView;
  label: string;
  shortLabel: string;
};
