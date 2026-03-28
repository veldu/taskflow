import React from 'react';
import { cn } from '../../lib/utils';
import type { ActiveTaskListChip } from './taskListUtils';

interface TaskListActiveChipsProps {
  chips: ActiveTaskListChip[];
}

const CHIP_STYLES: Record<ActiveTaskListChip['tone'], { borderColor: string; background: string }> = {
  search: {
    borderColor: 'rgba(255,255,255,0.14)',
    background: 'rgba(255,255,255,0.04)',
  },
  focus: {
    borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.5)',
    background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
  },
  filter: {
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.42)',
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1)',
  },
};

export const TaskListActiveChips: React.FC<TaskListActiveChipsProps> = ({ chips }) => {
  if (chips.length === 0) {
    return null;
  }

  return (
    <div
      className="rounded-[1.25rem] border px-3 py-2"
      style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.06)' }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
          Active context
        </span>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={chip.onRemove}
            className={cn(
              'rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition',
              'hover:brightness-110',
            )}
            style={CHIP_STYLES[chip.tone]}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
};
