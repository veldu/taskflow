import React from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { FacetDropdown } from '../../components/ui/FacetDropdown';
import type { TaskListWidgetConfig } from '../../types/widget';
import { cn } from '../../lib/utils';

const CONTROL_LABEL_SPACER = 'mb-2 block text-[11px] font-black uppercase tracking-[0.16em] opacity-0 select-none';
const CONTROL_LABEL_VISIBLE = 'block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]';

interface TaskListToolbarProps {
  activeWidgetFilterCount: number;
  filterPanel?: React.ReactNode;
  hasAnyActiveFilters: boolean;
  isFilterPanelOpen: boolean;
  onClearFilters: () => void;
  onSearchChange: (value: string) => void;
  onSortChange: (value: TaskListWidgetConfig['sort']) => void;
  onToggleFilters: () => void;
  sort: TaskListWidgetConfig['sort'];
  taskCount: number;
  taskSearchQuery: string;
}

export const TaskListToolbar: React.FC<TaskListToolbarProps> = ({
  activeWidgetFilterCount,
  filterPanel,
  hasAnyActiveFilters,
  isFilterPanelOpen,
  onClearFilters,
  onSearchChange,
  onSortChange,
  onToggleFilters,
  sort,
  taskCount,
  taskSearchQuery,
}) => {
  const sortOptions = [
    {
      id: 'due_date_asc',
      label: 'Deadline',
      description: 'Tasks with sooner deadlines first',
    },
    {
      id: 'updated_desc',
      label: 'Recently updated',
      description: 'Most recently changed tasks first',
    },
  ] satisfies Array<{ id: TaskListWidgetConfig['sort']; label: string; description: string }>;

  return (
    <div
      className="rounded-[1.45rem] border px-3.5 py-3"
      style={{
        borderColor: 'var(--surface-border)',
        background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02))',
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className={CONTROL_LABEL_VISIBLE}>Search</span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
          {taskCount} tasks
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-2.5">
        <div className="min-w-[300px] flex-[1.5]">
          <label className="relative block">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              type="search"
              value={taskSearchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search tasks in workspace"
              className="w-full rounded-[1rem] border py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
              style={{
                borderColor: 'rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.04)',
              }}
            />
          </label>
        </div>

        <FacetDropdown
          className="w-[170px] shrink-0"
          label=""
          emptyLabel="Sort tasks"
          items={sortOptions}
          selectedId={sort}
          onSelect={(value) => {
            if (!value) {
              return;
            }
            onSortChange(value as TaskListWidgetConfig['sort']);
          }}
        />

        <div className="relative shrink-0">
          <span className={CONTROL_LABEL_SPACER}>Filters</span>
          <button
            type="button"
            onClick={onToggleFilters}
            className={cn(
              'inline-flex items-center gap-2 rounded-[1rem] border px-3 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition',
              isFilterPanelOpen ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]' : '',
            )}
            style={{
              borderColor: isFilterPanelOpen || activeWidgetFilterCount > 0
                ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.48)'
                : 'rgba(255,255,255,0.12)',
              background: isFilterPanelOpen || activeWidgetFilterCount > 0
                ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)'
                : 'rgba(255,255,255,0.04)',
            }}
          >
            <SlidersHorizontal size={14} />
            Filters
            {activeWidgetFilterCount > 0 ? (
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' }}
                aria-hidden="true"
              />
            ) : null}
            {activeWidgetFilterCount > 0 ? (
              <span className="rounded-full bg-[rgba(255,255,255,0.1)] px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em]">
                {activeWidgetFilterCount}
              </span>
            ) : null}
          </button>
        </div>

        {hasAnyActiveFilters ? (
          <div>
            <span className={CONTROL_LABEL_SPACER}>Clear</span>
            <button
              type="button"
              onClick={onClearFilters}
              className="rounded-[1rem] border border-[rgba(255,255,255,0.12)] px-3 py-2.5 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

      {filterPanel ? (
        <div className="mt-3">
          {filterPanel}
        </div>
      ) : null}
    </div>
  );
};
