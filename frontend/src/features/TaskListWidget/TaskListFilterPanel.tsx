import React from 'react';
import type { TaskListWidgetConfig } from '../../types/widget';
import { cn } from '../../lib/utils';
import type {
  InitiativeOption,
  StateTypeOption,
  TagOption,
  TaskTypeOption,
  WorkflowOption,
} from './taskListUtils';
import { TaskListFilterDropdown, type TaskListFilterDropdownItem } from './TaskListFilterDropdown';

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

const SECTION_CLASS = 'space-y-2.5';

const completionOptions: Array<{ id: TaskListWidgetConfig['filters']['completion']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'completed', label: 'Done' },
];

const dateOptions: TaskListFilterDropdownItem[] = [
  { id: 'all', label: 'All dates' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This week' },
  { id: 'unscheduled', label: 'Unscheduled' },
];

const chipLabel = 'rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition';

const SectionHeader: React.FC<{ title: string }> = ({ title }) => (
  <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
    {title}
  </p>
);

const multiSelectItems = (items: Array<{ id: string; label: string; color?: string }>): TaskListFilterDropdownItem[] =>
  items.map((item) => ({
    id: item.id,
    label: item.label,
    color: item.color,
  }));

export const TaskListFilterPanel: React.FC<TaskListFilterPanelProps> = ({
  className,
  filters,
  onSetCompletion,
  onSetDate,
  onSetExactState,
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
  const exactStateDropdownItems = exactStateOptions.map((option) => ({
    id: option.id,
    label: option.label,
    color: option.color,
  }));

  return (
    <div className={cn('space-y-4', className)}>
      <section className={SECTION_CLASS}>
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

      <section className={SECTION_CLASS}>
        <SectionHeader title="Date" />
        <TaskListFilterDropdown
          dropdownId="task-list-date"
          menuTitle="Date"
          items={dateOptions}
          selectedId={filters.date}
          onSelect={(value) => onSetDate((value ?? 'all') as TaskListWidgetConfig['filters']['date'])}
          emptyLabel="All dates"
          label=""
        />
      </section>

      <section className={SECTION_CLASS}>
        <SectionHeader title="Workflows" />
        <TaskListFilterDropdown
          dropdownId="task-list-workflows"
          menuTitle="Workflows"
          selectionMode="multiple"
          emptyLabel="All workflows"
          items={multiSelectItems(workflowOptions)}
          selectedIds={filters.workflowIds}
          onToggle={onToggleWorkflow}
          label=""
          className="w-full"
        />
      </section>

      <section className={SECTION_CLASS}>
        <SectionHeader title="Exact State" />
        {filters.workflowIds.length === 0 ? (
          <div className="flex items-center justify-between rounded-2xl border px-4 py-3 text-sm text-[var(--text-secondary)]" style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.03)' }}>
            <span>Select one workflow first</span>
          </div>
        ) : (
          <TaskListFilterDropdown
            dropdownId="task-list-exact-state"
            menuTitle="Exact State"
            items={exactStateDropdownItems}
            selectedId={filters.stateId ?? ''}
            onSelect={(value) => onSetExactState(value || null)}
            emptyLabel={exactStateOptions.length > 0 ? 'All exact states' : 'No states available'}
            label=""
          />
        )}
      </section>

      <section className={SECTION_CLASS}>
        <SectionHeader title="Task Types" />
        <TaskListFilterDropdown
          dropdownId="task-list-task-types"
          menuTitle="Task Types"
          selectionMode="multiple"
          emptyLabel="All task types"
          items={multiSelectItems(taskTypeOptions)}
          selectedIds={filters.taskTypeIds}
          onToggle={onToggleTaskType}
          label=""
          className="w-full"
        />
      </section>

      <section className={SECTION_CLASS}>
        <SectionHeader title="Epics" />
        <TaskListFilterDropdown
          dropdownId="task-list-epics"
          menuTitle="Epics"
          selectionMode="multiple"
          emptyLabel="All epics"
          items={multiSelectItems(initiativeOptions)}
          selectedIds={filters.initiativeIds}
          onToggle={onToggleInitiative}
          label=""
          className="w-full"
        />
      </section>

      <section className={SECTION_CLASS}>
        <SectionHeader title="Tags" />
        <TaskListFilterDropdown
          dropdownId="task-list-tags"
          menuTitle="Tags"
          selectionMode="multiple"
          emptyLabel="All tags"
          items={multiSelectItems(tagOptions)}
          selectedIds={filters.tagIds}
          onToggle={onToggleTag}
          label=""
          className="w-full"
        />
      </section>

      <section className={SECTION_CLASS}>
        <SectionHeader title="State Type" />
        <div className="flex flex-wrap gap-2">
          {stateTypeOptions.map((option) => {
            const active = filters.stateTypes.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onToggleStateType(option.id)}
                className={chipLabel}
                style={{
                  borderColor: 'var(--surface-border)',
                  background: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)' : 'rgba(255,255,255,0.03)',
                  color: 'var(--text-primary)',
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
