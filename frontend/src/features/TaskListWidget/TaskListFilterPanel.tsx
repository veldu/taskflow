import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { TaskListWidgetConfig } from '../../types/widget';
import { cn } from '../../lib/utils';
import type {
  InitiativeOption,
  StateTypeOption,
  TagOption,
  TaskTypeOption,
  WorkflowOption,
} from './taskListUtils';

interface StateOption {
  id: string;
  label: string;
  color: string;
}

interface TaskListFilterPanelProps {
  className?: string;
  filters: TaskListWidgetConfig['filters'];
  onSetCompletion: (value: TaskListWidgetConfig['filters']['completion']) => void;
  onSetDate: (value: TaskListWidgetConfig['filters']['date']) => void;
  onSetExactState: (stateId: string | null) => void;
  onSetInitiativeIds: (initiativeIds: string[]) => void;
  onSetStateTypes: (stateTypes: StateTypeOption['id'][]) => void;
  onSetTagIds: (tagIds: string[]) => void;
  onSetTaskTypeIds: (taskTypeIds: string[]) => void;
  onSetWorkflowIds: (workflowIds: string[]) => void;
  onToggleStateType: (stateType: StateTypeOption['id']) => void;
  onToggleTag: (tagId: string) => void;
  onToggleTaskType: (taskTypeId: string) => void;
  onToggleWorkflow: (workflowId: string) => void;
  onToggleInitiative: (initiativeId: string) => void;
  exactStateOptions: StateOption[];
  initiativeOptions: InitiativeOption[];
  stateTypeOptions: StateTypeOption[];
  tagOptions: TagOption[];
  taskTypeOptions: TaskTypeOption[];
  workflowOptions: WorkflowOption[];
}

const SECTION_CLASS = 'space-y-1.5 border-t pt-3 first:border-t-0 first:pt-0';
const SECTION_STYLE = { borderColor: 'rgba(255,255,255,0.08)' } as const;

const completionOptions: Array<{ id: TaskListWidgetConfig['filters']['completion']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'completed', label: 'Done' },
];

const dateOptions: Array<{ id: TaskListWidgetConfig['filters']['date']; label: string }> = [
  { id: 'all', label: 'All dates' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This week' },
  { id: 'unscheduled', label: 'Unscheduled' },
];

const SectionHeader: React.FC<{ title: string }> = ({ title }) => (
  <p className="px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
    {title}
  </p>
);

const FilterRow: React.FC<{
  active?: boolean;
  disabled?: boolean;
  label: string;
  color?: string;
  onClick?: () => void;
}> = ({ active = false, disabled = false, label, color, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'flex w-full items-center justify-between rounded-[1rem] px-3 py-2.5 text-left text-sm transition',
      disabled ? 'cursor-not-allowed opacity-65' : 'hover:bg-[var(--surface-2)]',
    )}
    style={active
      ? {
        background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
        color: 'var(--text-primary)',
      }
      : {
        color: disabled ? 'var(--text-secondary)' : 'var(--text-primary)',
      }}
  >
    <span className="flex min-w-0 items-center gap-2">
      {color ? <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} /> : null}
      <span className="truncate font-medium">{label}</span>
    </span>
    {active ? <Check size={14} className="ml-3 shrink-0" /> : null}
  </button>
);

const summarizeSelection = <T extends { id: string; label: string }>(
  items: T[],
  selectedIds: string[],
  emptyLabel: string,
): string => {
  if (selectedIds.length === 0) {
    return emptyLabel;
  }

  const selectedItems = items.filter((item) => selectedIds.includes(item.id));
  if (selectedItems.length === 0) {
    return emptyLabel;
  }
  if (selectedItems.length === 1) {
    return selectedItems[0].label;
  }
  if (selectedItems.length === 2) {
    return `${selectedItems[0].label}, ${selectedItems[1].label}`;
  }
  return `${selectedItems.length} selected`;
};

const InlineFilterDropdown = <T extends { id: string; label: string; color?: string }>({
  allLabel,
  disabled,
  items,
  title,
  selectedIds,
  onClear,
  onToggle,
}: {
  allLabel: string;
  disabled?: boolean;
  items: T[];
  title: string;
  selectedIds: string[];
  onClear: () => void;
  onToggle: (id: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const summary = summarizeSelection(items, selectedIds, allLabel);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleItems = normalizedQuery
    ? items.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
    : items;
  const closeDropdown = () => {
    setOpen(false);
    setQuery('');
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current?.contains(target)) {
        return;
      }
      closeDropdown();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDropdown();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 10);

    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div ref={containerRef} className="relative p-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeDropdown();
            return;
          }
          setOpen(true);
        }}
        className={cn(
          'flex w-full items-center justify-between rounded-[1rem] px-3 py-2.5 text-left text-sm transition',
          disabled ? 'cursor-not-allowed opacity-65' : 'hover:bg-[var(--surface-2)]',
        )}
        style={{
          background: 'rgba(255,255,255,0.03)',
          color: disabled ? 'var(--text-secondary)' : 'var(--text-primary)',
        }}
      >
        <span className="min-w-0 truncate font-medium">{summary}</span>
        <ChevronDown size={14} className={`ml-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <div
          className="absolute left-1.5 right-1.5 top-[calc(100%+0.35rem)] z-50 max-h-72 overflow-y-auto rounded-[1.15rem] border p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.22)]"
          style={{
            borderColor: 'var(--surface-border)',
            background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 84%, var(--text-primary) 16%)',
          }}
        >
          <div className="border-b px-3 py-2" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
            <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">{title}</p>
          </div>
          <div className="border-b p-2" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
            <label
              className="flex items-center gap-2 rounded-[1rem] border px-3 py-2"
              style={{
                borderColor: 'rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
              }}
            >
              <Search size={14} className="shrink-0 text-[var(--text-secondary)]" />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`Search ${title.toLowerCase()}`}
                className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
              />
            </label>
          </div>
          <div className="grid gap-1 p-1.5">
            <FilterRow active={selectedIds.length === 0} label={allLabel} onClick={onClear} />
            {visibleItems.length > 0 ? (
              visibleItems.map((item) => (
                <FilterRow
                  key={item.id}
                  active={selectedIds.includes(item.id)}
                  color={item.color}
                  label={item.label}
                  onClick={() => onToggle(item.id)}
                />
              ))
            ) : (
              <div className="px-3 py-2.5 text-sm font-medium text-[var(--text-secondary)]">
                No matches
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export const TaskListFilterPanel: React.FC<TaskListFilterPanelProps> = ({
  className,
  filters,
  onSetCompletion,
  onSetDate,
  onSetExactState,
  onSetInitiativeIds,
  onSetStateTypes,
  onSetTagIds,
  onSetTaskTypeIds,
  onSetWorkflowIds,
  onToggleStateType,
  onToggleTag,
  onToggleTaskType,
  onToggleWorkflow,
  onToggleInitiative,
  exactStateOptions,
  initiativeOptions,
  stateTypeOptions,
  tagOptions,
  taskTypeOptions,
  workflowOptions,
}) => {
  return (
    <div className={cn('space-y-4', className)}>
      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Completion" />
        <div
          className="grid grid-cols-3 rounded-full border p-1"
          style={{
            borderColor: 'var(--surface-border)',
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          {completionOptions.map((option) => {
            const active = filters.completion === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onSetCompletion(option.id)}
                className="rounded-full px-3 py-2 text-[11px] font-bold uppercase tracking-[0.12em] transition"
                style={{
                  background: active ? 'var(--surface-1)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.24)' : 'none',
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Date" />
        <div className="grid gap-1 p-1.5">
          {dateOptions.map((option) => (
            <FilterRow
              key={option.id}
              active={filters.date === option.id}
              label={option.label}
              onClick={() => onSetDate(option.id)}
            />
          ))}
        </div>
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Workflows" />
        <InlineFilterDropdown
          allLabel="All workflows"
          items={workflowOptions}
          selectedIds={filters.workflowIds}
          title="Workflows"
          onClear={() => onSetWorkflowIds([])}
          onToggle={onToggleWorkflow}
        />
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Exact State" />
        {filters.workflowIds.length === 0 ? (
          <InlineFilterDropdown
            allLabel="Select one workflow first"
            disabled
            items={[]}
            selectedIds={[]}
            title="Exact State"
            onClear={() => onSetExactState(null)}
            onToggle={() => undefined}
          />
        ) : (
          <InlineFilterDropdown
            allLabel={exactStateOptions.length > 0 ? 'All exact states' : 'No states available'}
            disabled={exactStateOptions.length === 0}
            items={exactStateOptions}
            selectedIds={filters.stateId ? [filters.stateId] : []}
            title="Exact State"
            onClear={() => onSetExactState(null)}
            onToggle={(stateId) => onSetExactState(filters.stateId === stateId ? null : stateId)}
          />
        )}
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Task Types" />
        <InlineFilterDropdown
          allLabel="All task types"
          items={taskTypeOptions}
          selectedIds={filters.taskTypeIds}
          title="Task Types"
          onClear={() => onSetTaskTypeIds([])}
          onToggle={onToggleTaskType}
        />
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Epics" />
        <InlineFilterDropdown
          allLabel="All epics"
          items={initiativeOptions}
          selectedIds={filters.initiativeIds}
          title="Epics"
          onClear={() => onSetInitiativeIds([])}
          onToggle={onToggleInitiative}
        />
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="Tags" />
        <InlineFilterDropdown
          allLabel="All tags"
          items={tagOptions}
          selectedIds={filters.tagIds}
          title="Tags"
          onClear={() => onSetTagIds([])}
          onToggle={onToggleTag}
        />
      </section>

      <section className={SECTION_CLASS} style={SECTION_STYLE}>
        <SectionHeader title="State Type" />
        <div className="grid gap-1 p-1.5">
          <FilterRow active={filters.stateTypes.length === 0} label="All state types" onClick={() => onSetStateTypes([])} />
          {stateTypeOptions.map((option) => {
            const active = filters.stateTypes.includes(option.id);
            return (
              <FilterRow
                key={option.id}
                active={active}
                label={option.label}
                onClick={() => onToggleStateType(option.id)}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
};
