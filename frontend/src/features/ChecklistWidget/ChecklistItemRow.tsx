import React, { useCallback, useEffect, useRef } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { Check, Circle, GripVertical, Trash2 } from 'lucide-react';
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
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }

    textarea.style.height = '0px';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [item.label]);

  return (
    <div
      ref={setNodeRef}
      className="group flex items-start gap-3 rounded-[1.25rem] px-3 py-2.5 transition-colors hover:bg-[var(--accent-color-transparent)]"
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
          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[var(--text-secondary)] transition hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] hover:text-[var(--text-primary)]',
        ].join(' ')}
        style={{
          borderColor: item.completed ? 'rgba(34,197,94,0.28)' : 'rgba(255,255,255,0.1)',
          background: item.completed ? 'rgba(34,197,94,0.12)' : 'rgba(255,255,255,0.03)',
        }}
        aria-label={item.completed ? 'Mark as pending' : 'Mark as complete'}
      >
        {item.completed ? <Check size={14} strokeWidth={2.5} /> : <Circle size={17} />}
      </button>

      <textarea
        ref={textareaRef}
        value={item.label}
        rows={1}
        onChange={(event) => onLabelChange(item.id, event.target.value)}
        onBlur={(event) => onLabelCommit(item.id, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className={[
          'min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-1 text-sm font-semibold leading-5 outline-none',
          item.completed ? 'line-through opacity-60' : 'opacity-100',
        ].join(' ')}
      />

      <button
        type="button"
        onClick={() => onDelete(item.id)}
        className="mt-0.5 rounded-full p-1 text-[var(--text-secondary)] opacity-0 transition-opacity hover:bg-[var(--accent-color-transparent)] hover:text-[var(--accent-color)] group-hover:opacity-100"
        aria-label="Delete item"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
};
