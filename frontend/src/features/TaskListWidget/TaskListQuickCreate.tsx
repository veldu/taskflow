import React from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { FacetDropdown } from '../../components/ui/FacetDropdown';
import { getTaskTypeIconOption } from '../../lib/taskTypeIcons';
import { getCreateWorkflowSourceLabel } from './taskListUtils';
import type { CreateDestinationOption, CreateWorkflowContext, TaskTypeOption } from './taskListUtils';

const FIELD_LABEL_SPACER = 'mb-2 block text-[11px] font-black uppercase tracking-[0.16em] opacity-0 select-none';

interface TaskListQuickCreateProps {
  canCreateTask: boolean;
  createDestinationOptions: CreateDestinationOption[];
  createTitle: string;
  createWorkflowContext: CreateWorkflowContext | null;
  filteredCreateTaskTypeId: string;
  onCreate: () => Promise<void> | void;
  onCreateTitleChange: (value: string) => void;
  onSelectedTaskTypeIdChange: (value: string) => void;
  onSelectedWorkflowIdChange: (value: string) => void;
  selectedCreateTaskTypeId: string;
  selectedCreateWorkflowId: string;
  taskTypeOptions: TaskTypeOption[];
}

export const TaskListQuickCreate: React.FC<TaskListQuickCreateProps> = ({
  canCreateTask,
  createDestinationOptions,
  createTitle,
  createWorkflowContext,
  filteredCreateTaskTypeId,
  onCreate,
  onCreateTitleChange,
  onSelectedTaskTypeIdChange,
  onSelectedWorkflowIdChange,
  selectedCreateTaskTypeId,
  selectedCreateWorkflowId,
  taskTypeOptions,
}) => {
  const taskTypeItems = taskTypeOptions.map((taskType) => ({
    id: taskType.id,
    label: taskType.label,
    color: taskType.color,
    description: taskType.icon.trim() ? `Icon: ${getTaskTypeIconOption(taskType.icon).label}` : undefined,
  }));

  const createDestinationItems = createDestinationOptions.map((option) => ({
    id: option.id,
    label: option.label,
    description: option.group === 'simple_board' ? 'Simple board' : 'Reusable workflow',
  }));

  return (
    <div
      className="rounded-[1.35rem] border px-3 py-3"
      style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Quick Create
          </p>
        </div>
        {createWorkflowContext ? (
          <span
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]"
            style={{
              borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.35)',
              background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)',
            }}
          >
            <Sparkles size={12} />
            {createWorkflowContext.label}
            <span className="text-[var(--text-secondary)]">
              {getCreateWorkflowSourceLabel(createWorkflowContext.source)}
            </span>
          </span>
        ) : (
          <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Select a workflow to create
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1">
          <span className={FIELD_LABEL_SPACER}>Title</span>
          <input
            type="text"
            value={createTitle}
            onChange={(event) => onCreateTitleChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void onCreate();
              }
            }}
            placeholder="New task title"
            className="w-full rounded-xl border px-3 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
            style={{
              borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)',
              background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.26)',
            }}
          />
        </div>

        <FacetDropdown
          className="w-full shrink-0 lg:w-[160px]"
          label="Task Type"
          emptyLabel={filteredCreateTaskTypeId ? 'Use filtered type' : 'No type'}
          items={taskTypeItems}
          selectedId={selectedCreateTaskTypeId || null}
          onSelect={(value) => onSelectedTaskTypeIdChange(value ?? '')}
        />

        <FacetDropdown
          className="w-full shrink-0 lg:w-[160px]"
          label="Workflow"
          emptyLabel="Default"
          items={createDestinationItems}
          selectedId={selectedCreateWorkflowId || null}
          onSelect={(value) => onSelectedWorkflowIdChange(value ?? '')}
        />

        <div className="shrink-0">
          <span className={FIELD_LABEL_SPACER}>Create</span>
          <button
            type="button"
            onClick={() => void onCreate()}
            disabled={!canCreateTask}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-black text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40 lg:w-auto"
            style={{
              borderColor: 'var(--surface-border)',
              background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)',
            }}
          >
            <Plus size={15} />
            Create
          </button>
        </div>
      </div>
    </div>
  );
};
