import React, { useMemo } from 'react';
import { cn } from '../../lib/utils';
import type { ActiveTaskListChip } from './taskListUtils';

interface TaskListActiveChipsProps {
  chips: ActiveTaskListChip[];
  onClearAll: () => void;
}

const CHIP_STYLES: Record<ActiveTaskListChip['tone'], { color: string }> = {
  search: {
    color: 'var(--text-secondary)',
  },
  focus: {
    color: 'var(--text-secondary)',
  },
  filter: {
    color: 'var(--text-secondary)',
  },
};

export const TaskListActiveChips: React.FC<TaskListActiveChipsProps> = ({ chips, onClearAll }) => {
  const visibleChips = useMemo(() => chips.slice(0, 3), [chips]);
  const remainingCount = Math.max(chips.length - visibleChips.length, 0);

  if (chips.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[12px] leading-5">
      {visibleChips.map((chip, index) => (
        <React.Fragment key={chip.key}>
          <button
            type="button"
            onClick={chip.onRemove}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border border-transparent bg-transparent px-0 py-0 text-left transition hover:text-[var(--text-primary)] hover:underline',
            )}
            style={{ color: CHIP_STYLES[chip.tone].color }}
            title={`Remove ${chip.prefix.toLowerCase()}`}
          >
            <span className="font-medium capitalize">{chip.prefix.toLowerCase()}</span>
            <span>:</span>
            <span className="max-w-[12rem] truncate">{chip.label}</span>
          </button>
          {index < visibleChips.length - 1 ? (
            <span className="select-none text-[var(--text-secondary)]">·</span>
          ) : null}
        </React.Fragment>
      ))}

      {remainingCount > 0 ? (
        <>
          <span className="select-none text-[var(--text-secondary)]">·</span>
          <span className="text-[var(--text-secondary)]">+{remainingCount} more…</span>
        </>
      ) : null}

      <span className="select-none text-[var(--text-secondary)]">·</span>
      <button
        type="button"
        onClick={onClearAll}
        className="text-[rgb(var(--accent-r),var(--accent-g),var(--accent-b))] transition hover:underline"
      >
        Clear all
      </button>
    </div>
  );
};
