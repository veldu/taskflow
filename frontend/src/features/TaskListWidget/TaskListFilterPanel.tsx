import React from 'react';
import { FacetDropdown } from '../../components/ui/FacetDropdown';
import type { TaskListWidgetConfig } from '../../types/widget';
import type {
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
  filters: TaskListWidgetConfig['filters'];
  onClearWidgetFilters: () => void;
  onSetCompletion: (value: TaskListWidgetConfig['filters']['completion']) => void;
  onSetDate: (value: TaskListWidgetConfig['filters']['date']) => void;
  onSetExactState: (stateId: string | null) => void;
  onToggleStateType: (stateType: StateTypeOption['id']) => void;
  onToggleTag: (tagId: string) => void;
  onToggleTaskType: (taskTypeId: string) => void;
  onToggleWorkflow: (workflowId: string) => void;
  exactStateOptions: StateOption[];
  selectedWorkflowId: string | null;
  stateTypeOptions: StateTypeOption[];
  tagOptions: TagOption[];
  taskTypeOptions: TaskTypeOption[];
  workflowOptions: WorkflowOption[];
}

type ToggleChipOption = {
  id: string;
  label: string;
  color?: string;
};

const SEGMENT_BUTTON_CLASS = 'rounded-full border px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.12em] transition';

const renderToggleSection = (
  title: string,
  selectedValues: string[],
  options: ToggleChipOption[],
  onToggle: (value: string) => void,
) => {
  if (options.length === 0) {
    return null;
  }

  return (
    <div>
      <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
        {title}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = selectedValues.includes(option.id);
          const borderColor = option.color
            ? (active ? `${option.color}cc` : `${option.color}55`)
            : (active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)' : 'rgba(255,255,255,0.12)');
          const background = option.color
            ? (active ? `${option.color}22` : 'transparent')
            : (active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)' : 'transparent');

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onToggle(option.id)}
              className={SEGMENT_BUTTON_CLASS}
              style={{
                borderColor,
                background,
                color: 'var(--text-primary)',
              }}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const TaskListFilterPanel: React.FC<TaskListFilterPanelProps> = ({
  filters,
  onClearWidgetFilters,
  onSetCompletion,
  onSetDate,
  onSetExactState,
  onToggleStateType,
  onToggleTag,
  onToggleTaskType,
  onToggleWorkflow,
  exactStateOptions,
  selectedWorkflowId,
  stateTypeOptions,
  tagOptions,
  taskTypeOptions,
  workflowOptions,
}) => {
  const completionOptions: Array<{ id: TaskListWidgetConfig['filters']['completion']; label: string }> = [
    { id: 'all', label: 'All tasks' },
    { id: 'open', label: 'Open only' },
    { id: 'completed', label: 'Completed' },
  ];

  const dateOptions: Array<{ id: TaskListWidgetConfig['filters']['date']; label: string }> = [
    { id: 'all', label: 'All dates' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'today', label: 'Today' },
    { id: 'this_week', label: 'This week' },
    { id: 'unscheduled', label: 'Unscheduled' },
  ];

  return (
    <div
      className="rounded-[1.35rem] border px-3 py-3"
      style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Advanced Filters
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Persisted filters for this widget only.
          </p>
        </div>
        <button
          type="button"
          onClick={onClearWidgetFilters}
          className="rounded-xl border border-[rgba(255,255,255,0.12)] px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          Clear all
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Completion
            </p>
            <div className="flex flex-wrap gap-2">
              {completionOptions.map((option) => {
                const active = filters.completion === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onSetCompletion(option.id)}
                    className={SEGMENT_BUTTON_CLASS}
                    style={{
                      borderColor: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)' : 'rgba(255,255,255,0.12)',
                      background: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Date
            </p>
            <div className="flex flex-wrap gap-2">
              {dateOptions.map((option) => {
                const active = filters.date === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onSetDate(option.id)}
                    className={SEGMENT_BUTTON_CLASS}
                    style={{
                      borderColor: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55)' : 'rgba(255,255,255,0.12)',
                      background: active ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {renderToggleSection(
            'State Type',
            filters.stateTypes,
            stateTypeOptions,
            (stateTypeId) => onToggleStateType(stateTypeId as StateTypeOption['id']),
          )}
        </div>

        <div className="space-y-4">
          <FacetDropdown
            label="Workflows"
            selectionMode="multiple"
            emptyLabel="All workflows"
            items={workflowOptions}
            selectedIds={filters.workflowIds}
            onToggle={onToggleWorkflow}
          />

          {filters.workflowIds.length === 0 ? (
            <div>
              <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Exact State
              </p>
              <div
                className="rounded-xl border px-3 py-2 text-sm text-[var(--text-secondary)]"
                style={{
                  borderColor: 'var(--surface-border)',
                  background: 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 88%, var(--text-primary) 12%)',
                }}
              >
                Select one workflow first.
              </div>
            </div>
          ) : null}

          {selectedWorkflowId ? (
            <FacetDropdown
              label="Exact State"
              emptyLabel={exactStateOptions.length > 0 ? 'All exact states' : 'No states in this workflow'}
              items={exactStateOptions}
              selectedId={filters.stateId}
              onSelect={onSetExactState}
            />
          ) : null}

          <FacetDropdown
            label="Task Types"
            selectionMode="multiple"
            emptyLabel="All task types"
            items={taskTypeOptions.map((taskType) => ({
              id: taskType.id,
              label: taskType.label,
              color: taskType.color,
            }))}
            selectedIds={filters.taskTypeIds}
            onToggle={onToggleTaskType}
          />

          <FacetDropdown
            label="Tags"
            selectionMode="multiple"
            emptyLabel="All tags"
            items={tagOptions}
            selectedIds={filters.tagIds}
            onToggle={onToggleTag}
          />
        </div>
      </div>
    </div>
  );
};
