import React, { useCallback } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { Check, GripVertical, Trash2 } from 'lucide-react';
import type { ChecklistItem } from '../../types/widget';

interface ChecklistItemRowProps {
  item: ChecklistItem;
  index: number;
  onToggle: (itemId: string) => void;
  onLabelChange: (itemId: string, label: string) => void;
  onLabelCommit: (itemId: string, label: string) => void;
  onDelete: (itemId: string) => void;
}

export const ChecklistItemRow: React.FC<ChecklistItemRowProps> = ({
  item,
  index,
  onToggle,
  onLabelChange,
  onLabelCommit,
  onDelete,
}) => {
  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `checklist-item-${item.id}`,
    data: {
      type: 'checklist-item',
      itemId: item.id,
      index,
    },
  });

  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `drop-checklist-item-${item.id}`,
    data: {
      type: 'checklist-item',
      itemId: item.id,
      index,
    },
  });

  const setNodeRef = useCallback((node: HTMLDivElement | null) => {
    setDraggableNodeRef(node);
    setDroppableNodeRef(node);
  }, [setDraggableNodeRef, setDroppableNodeRef]);

  return (
    <div
      ref={setNodeRef}
      className="group flex items-center gap-3 rounded-full px-3 py-2.5 transition-colors hover:bg-[var(--accent-color-transparent)]"
      style={{
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.6 : 1,
        background: isOver ? 'var(--accent-color-transparent)' : 'transparent',
      }}
    >
      <button
        type="button"
        className="rounded-md p-1 text-[var(--text-secondary)] transition hover:bg-[var(--accent-color-transparent)] hover:text-[var(--accent-color)]"
        onPointerDown={(event) => event.stopPropagation()}
        aria-label="Reorder item"
        {...listeners}
        {...attributes}
      >
        <GripVertical size={14} />
      </button>

      <button
        type="button"
        onClick={() => onToggle(item.id)}
        className={[
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition',
          item.completed ? 'text-[var(--text-primary)]' : 'text-transparent',
        ].join(' ')}
        style={{
          borderColor: item.completed
            ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)'
            : 'var(--surface-border)',
          background: item.completed
            ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)'
            : 'transparent',
        }}
        aria-label={item.completed ? 'Mark as pending' : 'Mark as complete'}
      >
        <Check size={14} strokeWidth={3} />
      </button>

      <input
        value={item.label}
        onChange={(event) => onLabelChange(item.id, event.target.value)}
        onBlur={(event) => onLabelCommit(item.id, event.target.value)}
        className={[
          'min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none',
          item.completed ? 'line-through opacity-60' : 'opacity-100',
        ].join(' ')}
      />

      <button
        type="button"
        onClick={() => onDelete(item.id)}
        className="rounded-full p-1 text-[var(--text-secondary)] opacity-0 transition-opacity hover:bg-[var(--accent-color-transparent)] hover:text-[var(--accent-color)] group-hover:opacity-100"
        aria-label="Delete item"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
};
