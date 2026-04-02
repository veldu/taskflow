import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Filter, Plus, Search } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { TaskListWidgetConfig } from '../../types/widget';

interface TaskListToolbarProps {
  activeWidgetFilterCount: number;
  canCreateTask: boolean;
  filterPanel?: React.ReactNode;
  isFilterPanelOpen: boolean;
  onClearWidgetFilters: () => void;
  onOpenCreateTask: () => void;
  onSearchChange: (value: string) => void;
  onSortChange: (value: TaskListWidgetConfig['sort']) => void;
  onToggleFilters: () => void;
  sort: TaskListWidgetConfig['sort'];
  taskSearchQuery: string;
}

const SORT_OPTIONS: Array<{
  id: TaskListWidgetConfig['sort'];
  label: string;
  description: string;
}> = [
  {
    id: 'due_date_asc',
    label: 'Deadline',
    description: 'Soonest deadlines first',
  },
  {
    id: 'created_desc',
    label: 'Creation date',
    description: 'Newest tasks first',
  },
];

const ACTION_BUTTON_CLASS =
  'flex h-8 w-8 items-center justify-center rounded-full border text-[var(--text-secondary)] transition duration-200';
const ACTION_BUTTON_ACTIVE_STYLE = {
  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.45)',
  background: 'rgba(255,255,255,0.06)',
  color: 'var(--text-primary)',
} as const;
const ACTION_BUTTON_INACTIVE_STYLE = {
  borderColor: 'rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.04)',
} as const;

export const TaskListToolbar: React.FC<TaskListToolbarProps> = ({
  activeWidgetFilterCount,
  canCreateTask,
  filterPanel,
  isFilterPanelOpen,
  onClearWidgetFilters,
  onOpenCreateTask,
  onSearchChange,
  onSortChange,
  onToggleFilters,
  sort,
  taskSearchQuery,
}) => {
  const [isSortOpen, setIsSortOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const selectedSort = useMemo(
    () => SORT_OPTIONS.find((option) => option.id === sort) ?? SORT_OPTIONS[0],
    [sort],
  );
  const isSortActive = sort !== SORT_OPTIONS[0].id;

  useEffect(() => {
    if (!isSortOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (sortMenuRef.current?.contains(target)) {
        return;
      }
      setIsSortOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSortOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSortOpen]);

  return (
    <div className="relative flex flex-wrap items-center gap-2.5">
      <label className="relative min-w-[220px] flex-1">
        <Search
          size={14}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
        />
        <input
          type="search"
          value={taskSearchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search tasks"
          className="w-full rounded-full border py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
          style={{
            borderColor: 'rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.04)',
          }}
        />
      </label>

      <div ref={sortMenuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setIsSortOpen((current) => !current)}
          aria-label={`Sort tasks by ${selectedSort.label.toLowerCase()}`}
          title={`Sort: ${selectedSort.label}`}
          className={cn(
            ACTION_BUTTON_CLASS,
            'hover:text-[var(--text-primary)] hover:brightness-110',
            isSortActive || isSortOpen ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : '',
          )}
          style={isSortActive || isSortOpen ? ACTION_BUTTON_ACTIVE_STYLE : ACTION_BUTTON_INACTIVE_STYLE}
        >
          <ArrowUpDown size={14} strokeWidth={2.2} />
        </button>

        {isSortOpen ? (
          <div
            className="absolute right-0 top-[calc(100%+0.45rem)] z-30 w-[240px] overflow-hidden rounded-[1.25rem] border shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
            style={{
              borderColor: 'var(--surface-border)',
              background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 82%, var(--text-primary) 18%)',
            }}
          >
            {SORT_OPTIONS.map((option) => {
              const active = option.id === sort;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    onSortChange(option.id);
                    setIsSortOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-start gap-3 border-b border-transparent px-4 py-3 text-left transition last:border-b-0',
                    active ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : 'hover:bg-[var(--surface-2)]',
                  )}
                  style={active
                    ? {
                      background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 74%, var(--text-primary) 14%, rgb(var(--accent-r),var(--accent-g),var(--accent-b)) 12%)',
                      border: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)',
                    }
                    : {
                      borderColor: 'transparent',
                    }}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[var(--text-primary)]">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{option.description}</span>
                  </div>
                  {active ? (
                    <span className="mt-0.5 h-2.5 w-2.5 rounded-full bg-[rgb(var(--accent-r),var(--accent-g),var(--accent-b))]" />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={onToggleFilters}
            aria-label="Open task filters"
            title="Filters"
            className={cn(
              ACTION_BUTTON_CLASS,
              'relative',
              'hover:text-[var(--text-primary)] hover:brightness-110',
              isFilterPanelOpen || activeWidgetFilterCount > 0 ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : '',
            )}
            style={isFilterPanelOpen || activeWidgetFilterCount > 0 ? ACTION_BUTTON_ACTIVE_STYLE : ACTION_BUTTON_INACTIVE_STYLE}
          >
            <Filter size={14} strokeWidth={2.2} />
            {activeWidgetFilterCount > 0 ? (
              <span
                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[rgba(0,0,0,0.35)]"
                style={{ background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }}
                aria-hidden="true"
              />
            ) : null}
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenCreateTask}
          disabled={!canCreateTask}
          aria-label="Create task"
          title="Create task"
          className={cn(
            ACTION_BUTTON_CLASS,
            'hover:text-[var(--text-primary)] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50',
          )}
          style={ACTION_BUTTON_INACTIVE_STYLE}
        >
          <Plus size={14} strokeWidth={2.2} />
        </button>
      </div>

      {isFilterPanelOpen && filterPanel ? (
        <div
          className="absolute right-0 top-full z-50 mt-2 w-[320px] max-h-[min(34rem,calc(100vh-9rem))] overflow-y-auto rounded-[1.65rem] border p-4 shadow-[0_24px_80px_rgba(0,0,0,0.34)]"
          style={{
            borderColor: 'rgba(255,255,255,0.10)',
            background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 90%, var(--text-primary) 10%)',
            backdropFilter: 'blur(26px) saturate(1.12)',
            WebkitBackdropFilter: 'blur(26px) saturate(1.12)',
          }}
          >
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-[rgba(255,255,255,0.08)] pb-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                  Filters
                </p>
              </div>
              <button
                type="button"
                onClick={onClearWidgetFilters}
                className="rounded-full border border-transparent px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                Clear all
              </button>
            </div>
            {filterPanel}
        </div>
      ) : null}
    </div>
  );
};
