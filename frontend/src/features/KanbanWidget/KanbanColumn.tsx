import React, { Fragment, useRef } from 'react';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import type { KanbanColumn as KanbanColumnData, KanbanTaskEntity } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import { useWorkspaceOverlayScale } from '../workspace/useWorkspaceOverlay';
import { KanbanTask, KanbanTaskPlaceholder } from './KanbanTask';

const KANBAN_NEW_TASK_BUTTON_CLASS =
  'mt-3 flex items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-sm font-semibold text-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition';

const KANBAN_NEW_TASK_BUTTON_IDLE_CLASS =
  '';

const KANBAN_NEW_TASK_BUTTON_HOVER_CLASS =
  'hover:brightness-105';

interface KanbanColumnProps {
  column: KanbanColumnData;
  columnIndex: number;
  tasks: KanbanTaskEntity[];
  taskTypesById: Record<string, TaskTypeEntity>;
  canEditColumn: boolean;
  onRenameColumn: (columnId: string, title: string) => void;
  onUpdateColumnColor: (columnId: string, color: string) => void;
  onDeleteColumn: (columnId: string) => void;
  onCreateTask: (columnId: string) => void;
  onTaskMovePointerDown?: (payload: {
    pointerId: number;
    taskId: string;
    columnId: string;
    index: number;
    clientX: number;
    clientY: number;
    pointerOffsetX: number;
    pointerOffsetY: number;
    cardWidth: number;
    cardHeight: number;
  }) => void;
  onColumnMovePointerDown?: (payload: {
    pointerId: number;
    columnId: string;
    index: number;
    clientX: number;
    clientY: number;
    pointerOffsetX: number;
    pointerOffsetY: number;
    cardWidth: number;
    cardHeight: number;
  }) => void;
  onUpdateTask: (taskId: string, title: string) => void;
  onToggleTaskComplete: (task: KanbanTaskEntity) => void;
  isTaskCompleted: (task: KanbanTaskEntity) => boolean;
  canToggleTaskComplete: (task: KanbanTaskEntity) => boolean;
  onDeleteTask: (taskId: string) => void;
  onOpenTaskDetails: (task: KanbanTaskEntity) => void;
  placeholderIndex: number | null;
  draggedTask: KanbanTaskEntity | null;
  isTaskDragTargetInvalid: boolean;
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  column,
  columnIndex,
  tasks,
  taskTypesById,
  canEditColumn,
  onRenameColumn,
  onUpdateColumnColor,
  onDeleteColumn,
  onCreateTask,
  onTaskMovePointerDown,
  onColumnMovePointerDown,
  onUpdateTask,
  onToggleTaskComplete,
  isTaskCompleted,
  canToggleTaskComplete,
  onDeleteTask,
  onOpenTaskDetails,
  placeholderIndex,
  draggedTask,
  isTaskDragTargetInvalid,
}) => {
  const columnCardRef = useRef<HTMLElement | null>(null);
  const workspaceScale = useWorkspaceOverlayScale();

  const commitTitle = (value: string, input: HTMLInputElement | null) => {
    const nextTitle = value.trim();
    if (nextTitle && nextTitle !== column.title) {
      onRenameColumn(column.id, nextTitle);
      return;
    }

    if (!nextTitle && input) {
      input.value = column.title;
    }
  };

  const shouldRenderPlaceholderAt = (index: number) => placeholderIndex === index;
  const shouldRenderPlaceholderAtEnd = placeholderIndex === tasks.length;

  return (
    <section
      ref={columnCardRef}
      data-kanban-column-id={column.id}
      style={{
        borderColor: isTaskDragTargetInvalid
          ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.56)'
          : 'var(--surface-border)',
        background: isTaskDragTargetInvalid
          ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08)'
          : 'var(--surface-2)',
        boxShadow: isTaskDragTargetInvalid
          ? '0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08), inset 0 1px 0 rgba(255,255,255,0.16)'
          : undefined,
      }}
      className={[
        'flex h-full min-h-0 w-[280px] min-w-[280px] flex-col rounded-[1.5rem] border p-3 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition',
      ].join(' ')}
    >
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          className="shrink-0 rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
          onPointerDown={(event) => event.stopPropagation()}
          disabled={!canEditColumn}
          onPointerDownCapture={(event) => {
            if (!canEditColumn) {
              return;
            }

            const card = columnCardRef.current;
            if (!(card instanceof HTMLElement)) {
              return;
            }

            const rect = card.getBoundingClientRect();
            const safeWorkspaceScale = workspaceScale > 0 ? workspaceScale : 1;

            onColumnMovePointerDown?.({
              pointerId: event.pointerId,
              columnId: column.id,
              index: columnIndex,
              clientX: event.clientX,
              clientY: event.clientY,
              pointerOffsetX: (event.clientX - rect.left) / safeWorkspaceScale,
              pointerOffsetY: (event.clientY - rect.top) / safeWorkspaceScale,
              cardWidth: card.offsetWidth,
              cardHeight: card.offsetHeight,
            });
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <GripVertical size={14} />
        </button>
        {canEditColumn ? (
          <ColorPickerPopover
            color={column.color}
            onChange={(color) => onUpdateColumnColor(column.id, color)}
            title="Select state color"
            className="shrink-0"
            size="sm"
          />
        ) : (
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border"
            style={{ backgroundColor: column.color, borderColor: 'rgba(255,255,255,0.55)' }}
          />
        )}
        <input
          key={`${column.id}-${column.title}`}
          defaultValue={column.title}
          onBlur={(event) => commitTitle(event.currentTarget.value, event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              (event.currentTarget as HTMLInputElement).blur();
            }

            if (event.key === 'Escape') {
              event.preventDefault();
              event.currentTarget.value = column.title;
              event.currentTarget.blur();
            }
          }}
          disabled={!canEditColumn}
          className="min-w-0 flex-1 rounded-xl border border-transparent bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] focus:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)]"
          style={{ background: 'var(--surface-1)' }}
        />
        <button
          type="button"
          onClick={() => onDeleteColumn(column.id)}
          disabled={!canEditColumn || tasks.length > 0}
          className="shrink-0 rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div
        data-kanban-column-scroll="true"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
        style={{ touchAction: 'pan-y' }}
      >
        {tasks.map((task, index) => (
          <Fragment key={task.id}>
            {shouldRenderPlaceholderAt(index) ? <KanbanTaskPlaceholder task={draggedTask} /> : null}
            <KanbanTask
              task={task}
              columnId={column.id}
              index={index}
              taskType={task.task_type_id ? (taskTypesById[task.task_type_id] ?? null) : null}
              onMovePointerDown={onTaskMovePointerDown}
              onUpdateTask={onUpdateTask}
              onToggleComplete={onToggleTaskComplete}
              onDeleteTask={onDeleteTask}
              onOpenDetails={onOpenTaskDetails}
              isCompleted={isTaskCompleted(task)}
              canToggleComplete={canToggleTaskComplete(task)}
            />
          </Fragment>
        ))}
        {shouldRenderPlaceholderAtEnd ? <KanbanTaskPlaceholder task={draggedTask} /> : null}
      </div>

      <button
        type="button"
        onClick={() => onCreateTask(column.id)}
        className={[
          KANBAN_NEW_TASK_BUTTON_CLASS,
          KANBAN_NEW_TASK_BUTTON_IDLE_CLASS,
          KANBAN_NEW_TASK_BUTTON_HOVER_CLASS,
        ].join(' ')}
        style={{
          borderColor: 'var(--surface-border)',
          background: isTaskDragTargetInvalid ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)' : 'var(--surface-3)',
        }}
      >
        <Plus size={14} />
        New Task
      </button>
    </section>
  );
};

interface KanbanColumnDragGhostProps {
  column: KanbanColumnData;
  width?: number;
}

export const KanbanColumnDragGhost: React.FC<KanbanColumnDragGhostProps> = ({
  column,
  width,
}) => {
  const kindLabel = column.kind === 'pending'
    ? 'Pending'
    : column.kind === 'active'
      ? 'Active'
      : column.kind === 'done'
        ? 'Done'
        : 'Cancelled';

  return (
    <div
      className="overflow-hidden rounded-[1.5rem] border p-3 backdrop-blur-xl shadow-[0_16px_40px_rgba(0,0,0,0.22)]"
      style={{
        width: width ?? 280,
        minWidth: width ?? 280,
        borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.42)',
        background: 'var(--surface-1)',
      }}
    >
      <div className="flex items-center gap-2">
        <span className="rounded-lg p-2 text-[var(--text-secondary)]">
          <GripVertical size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border"
              style={{ backgroundColor: column.color, borderColor: 'rgba(255,255,255,0.55)' }}
            />
            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {column.title}
            </span>
          </div>
          <p className="mt-1 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            {kindLabel}
          </p>
        </div>
      </div>
    </div>
  );
};

interface KanbanColumnPlaceholderProps {
  width?: number;
}

export const KanbanColumnPlaceholder: React.FC<KanbanColumnPlaceholderProps> = ({ width }) => (
  <div
    className="flex h-full min-h-[120px] flex-col rounded-[1.5rem] border border-dashed p-3"
    style={{
      width: width ?? 280,
      minWidth: width ?? 280,
      borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.45)',
      background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08)',
      boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08)',
    }}
  >
    <div className="flex h-full items-center justify-center rounded-[1.25rem] border border-dashed border-[rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.18)]">
      <span className="px-3 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
        Drop Here
      </span>
    </div>
  </div>
);
