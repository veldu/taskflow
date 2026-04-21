import React, { useMemo, useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import { TaskTypeIcon } from '../../lib/taskTypeIcons';
import { TASK_TYPE_ICON_OPTIONS } from '../../lib/taskTypeIconOptions';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';

interface TaskTypeManagerPanelProps {
  workspaceId: string;
  taskTypes: TaskTypeEntity[];
  workflows: WorkflowEntity[];
  onCreated?: (taskTypeId: string) => void;
}

type TaskTypeCardProps = {
  workspaceId: string;
  taskType: TaskTypeEntity;
  workflowOptions: DropdownSelectItem[];
  iconOptions: DropdownSelectItem[];
  updateTaskType: ReturnType<typeof useTaskTypeStore.getState>['updateTaskType'];
  deleteTaskType: ReturnType<typeof useTaskTypeStore.getState>['deleteTaskType'];
  setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
};

const TaskTypeCard: React.FC<TaskTypeCardProps> = ({
  workspaceId,
  taskType,
  workflowOptions,
  iconOptions,
  updateTaskType,
  deleteTaskType,
  setErrorMessage,
}) => {
  const [nameDraft, setNameDraft] = useState(taskType.name);

  const commitName = async () => {
    const nextName = nameDraft.trim();
    if (!nextName || nextName === taskType.name) {
      setNameDraft(taskType.name);
      return;
    }

    try {
      setErrorMessage(null);
      await updateTaskType(workspaceId, taskType.id, { name: nextName });
    } catch (error) {
      console.error('Error updating task type name', error);
      setErrorMessage('The task type name could not be saved.');
      setNameDraft(taskType.name);
    }
  };

  const handleSelectIcon = async (icon: string) => {
    if (icon === taskType.icon) {
      return;
    }

    try {
      setErrorMessage(null);
      await updateTaskType(workspaceId, taskType.id, { icon });
    } catch (error) {
      console.error('Error updating task type icon', error);
      setErrorMessage('The task type icon could not be saved.');
    }
  };

  const handleDeleteTaskType = async () => {
    try {
      setErrorMessage(null);
      await deleteTaskType(workspaceId, taskType.id);
    } catch (error) {
      console.error('Error deleting task type', error);
      setErrorMessage('The task type could not be deleted. It may still be used by tasks.');
    }
  };

  const handleSelectDefaultWorkflow = async (workflowId: string) => {
    try {
      setErrorMessage(null);
      await updateTaskType(workspaceId, taskType.id, {
        default_workflow_id: workflowId || null,
      });
    } catch (error) {
      console.error('Error updating default workflow', error);
      setErrorMessage('The default workflow could not be saved.');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <ColorPickerPopover
        color={taskType.color}
        onChange={(color) => {
          void updateTaskType(workspaceId, taskType.id, { color })
            .then(() => setErrorMessage(null))
            .catch((error) => {
              console.error('Error updating task type color', error);
              setErrorMessage('The task type color could not be saved.');
            });
        }}
        title="Select task type color"
        className="shrink-0"
      />

      <div className="relative z-20 shrink-0">
        <DropdownSelect
          menuTitle="Task Type Icon"
          items={iconOptions}
          selectedId={taskType.icon}
          onSelect={(icon) => {
            if (!icon) {
              return;
            }
            void handleSelectIcon(icon);
          }}
          searchable
          searchPlaceholder="Search icons..."
          emptyLabel="No icon"
          triggerAriaLabel="Select task type icon"
          triggerClassName="h-10 w-12 rounded-[999px] px-2 py-0"
          clearable={false}
          renderTriggerContent={({ isOpen }) => (
            <span className="flex w-full items-center justify-center gap-1 text-[var(--text-primary)]">
              <TaskTypeIcon iconId={taskType.icon} size={17} />
              <ChevronDown
                size={14}
                className={`shrink-0 text-[var(--text-secondary)] transition-transform ${isOpen ? 'rotate-180' : ''}`}
              />
            </span>
          )}
        />
      </div>

      <input
        value={nameDraft}
        onChange={(event) => {
          setNameDraft(event.target.value);
        }}
        onBlur={() => void commitName()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            (event.currentTarget as HTMLInputElement).blur();
          }
        }}
        className="min-w-[12rem] flex-[1_1_15rem] rounded-[999px] border px-4 py-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
        placeholder="Task type name"
      />

      <div className="min-w-[10rem] flex-none">
        <DropdownSelect
          menuTitle="Select default workflow"
          items={workflowOptions}
          selectedId={taskType.default_workflow_id ?? ''}
          onSelect={(workflowId) => {
            if (workflowId === null) {
              return;
            }
            void handleSelectDefaultWorkflow(workflowId);
          }}
          emptyLabel="Select default workflow"
          triggerAriaLabel="Select default workflow"
          triggerClassName="min-h-11 rounded-[999px] px-3 py-2.5"
          clearable={false}
        />
      </div>

      <button
        type="button"
        onClick={() => void handleDeleteTaskType()}
        className="shrink-0 rounded-[999px] p-2 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500"
        title="Delete task type"
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
};

export const TaskTypeManagerPanel: React.FC<TaskTypeManagerPanelProps> = ({
  workspaceId,
  taskTypes,
  workflows,
  onCreated,
}) => {
  const createTaskType = useTaskTypeStore((state) => state.createTaskType);
  const updateTaskType = useTaskTypeStore((state) => state.updateTaskType);
  const deleteTaskType = useTaskTypeStore((state) => state.deleteTaskType);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reusableWorkflows = useMemo(
    () => workflows.filter((workflow) => workflow.mode === 'reusable'),
    [workflows],
  );
  const workflowOptions = useMemo<DropdownSelectItem[]>(() => ([
    {
      id: '',
      label: 'No workflow',
      description: 'This type does not suggest a workflow.',
    },
    ...reusableWorkflows.map((workflow) => ({
      id: workflow.id,
      label: workflow.name,
      description: `${workflow.states.length} states`,
    })),
  ]), [reusableWorkflows]);
  const iconOptions = useMemo<DropdownSelectItem[]>(() => (
    TASK_TYPE_ICON_OPTIONS.map((option) => ({
      id: option.id,
      label: option.label,
      description: 'Task type icon',
      keywords: [option.id, option.label],
      icon: <TaskTypeIcon iconId={option.id} size={16} />,
    }))
  ), []);

  const handleCreateTaskType = async () => {
    try {
      setErrorMessage(null);
      const created = await createTaskType(workspaceId, {
        name: 'New Type',
        icon: 'square',
        color: '#64748b',
      });
      onCreated?.(created.id);
    } catch (error) {
      console.error('Error creating task type', error);
      setErrorMessage('The task type could not be created.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Task types
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Types classify tasks and can suggest a default reusable workflow.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCreateTaskType()}
          className="inline-flex items-center gap-2 rounded-[999px] border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition"
          style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
        >
          <Plus size={14} />
          New Type
        </button>
      </div>

      {errorMessage ? (
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm"
          style={{ borderColor: 'rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.08)', color: 'var(--text-primary)' }}
        >
          {errorMessage}
        </div>
      ) : null}

      {taskTypes.length === 0 ? (
        <div
          className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          No task types yet. Create one to segment tasks while reusing the same workflow across boards.
        </div>
      ) : null}

      <div className="space-y-3">
        {taskTypes.map((taskType) => {
          return (
            <TaskTypeCard
              key={taskType.id}
              workspaceId={workspaceId}
              taskType={taskType}
              workflowOptions={workflowOptions}
              iconOptions={iconOptions}
              updateTaskType={updateTaskType}
              deleteTaskType={deleteTaskType}
              setErrorMessage={setErrorMessage}
            />
          );
        })}
      </div>

    </div>
  );
};
