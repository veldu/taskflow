import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import { TASK_TYPE_ICON_OPTIONS, TaskTypeIcon } from '../../lib/taskTypeIcons';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';

interface TaskTypeManagerPanelProps {
  workspaceId: string;
  taskTypes: TaskTypeEntity[];
  workflows: WorkflowEntity[];
}

export const TaskTypeManagerPanel: React.FC<TaskTypeManagerPanelProps> = ({
  workspaceId,
  taskTypes,
  workflows,
}) => {
  const createTaskType = useTaskTypeStore((state) => state.createTaskType);
  const updateTaskType = useTaskTypeStore((state) => state.updateTaskType);
  const deleteTaskType = useTaskTypeStore((state) => state.deleteTaskType);

  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reusableWorkflows = useMemo(
    () => workflows.filter((workflow) => workflow.mode === 'reusable'),
    [workflows],
  );
  const workflowOptions = useMemo<DropdownSelectItem[]>(() => ([
    {
      id: '',
      label: 'No default workflow',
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

  useEffect(() => {
    setNameDrafts(
      Object.fromEntries(taskTypes.map((taskType) => [taskType.id, taskType.name])),
    );
  }, [taskTypes]);

  const handleCreateTaskType = async () => {
    try {
      setErrorMessage(null);
      await createTaskType(workspaceId, {
        name: 'New Type',
        icon: 'square',
        color: '#64748b',
      });
    } catch (error) {
      console.error('Error creating task type', error);
      setErrorMessage('The task type could not be created.');
    }
  };

  const commitName = async (taskType: TaskTypeEntity) => {
    const nextName = (nameDrafts[taskType.id] ?? '').trim();
    if (!nextName || nextName === taskType.name) {
      setNameDrafts((current) => ({
        ...current,
        [taskType.id]: taskType.name,
      }));
      return;
    }

    try {
      setErrorMessage(null);
      await updateTaskType(workspaceId, taskType.id, { name: nextName });
    } catch (error) {
      console.error('Error updating task type name', error);
      setErrorMessage('The task type name could not be saved.');
      setNameDrafts((current) => ({
        ...current,
        [taskType.id]: taskType.name,
      }));
    }
  };

  const handleSelectIcon = async (taskType: TaskTypeEntity, icon: string) => {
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

  const handleDeleteTaskType = async (taskTypeId: string) => {
    try {
      setErrorMessage(null);
      await deleteTaskType(workspaceId, taskTypeId);
    } catch (error) {
      console.error('Error deleting task type', error);
      setErrorMessage('The task type could not be deleted. It may still be used by tasks.');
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
          className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition"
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
            <div
              key={taskType.id}
              className="space-y-3 rounded-[1.5rem] border p-4"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
            >
              <div className="flex items-center gap-3">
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
                />
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border text-[var(--text-primary)]"
                  style={{ borderColor: `${taskType.color}55`, background: `${taskType.color}22` }}
                >
                  <TaskTypeIcon iconId={taskType.icon} size={18} />
                </div>
                <input
                  value={nameDrafts[taskType.id] ?? taskType.name}
                  onChange={(event) => {
                    const value = event.target.value;
                    setNameDrafts((current) => ({
                      ...current,
                      [taskType.id]: value,
                    }));
                  }}
                  onBlur={() => void commitName(taskType)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      (event.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  className="min-w-0 flex-1 rounded-2xl border px-4 py-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
                  style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
                  placeholder="Task type name"
                />
                <button
                  type="button"
                  onClick={() => void handleDeleteTaskType(taskType.id)}
                  className="shrink-0 rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-500"
                  title="Delete task type"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="grid gap-3 md:grid-cols-[minmax(0,0.55fr)_minmax(0,1fr)]">
                <div>
                  <label className="mb-2 block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                    Icon
                  </label>
                  <div className="relative z-20">
                    <DropdownSelect
                      menuTitle="Task Type Icon"
                      items={iconOptions}
                      selectedId={taskType.icon}
                      onSelect={(icon) => {
                        void handleSelectIcon(taskType, icon);
                      }}
                      searchable
                      searchPlaceholder="Search icons..."
                      emptyLabel="No icon"
                    />
                  </div>
                </div>

                <div className="relative z-20">
                  <label className="mb-2 block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                    Default workflow
                  </label>
                  <DropdownSelect
                    menuTitle="Default Workflow"
                    items={workflowOptions}
                    selectedId={taskType.default_workflow_id ?? ''}
                    onSelect={(workflowId) => {
                      void updateTaskType(workspaceId, taskType.id, {
                        default_workflow_id: workflowId || null,
                      })
                        .then(() => setErrorMessage(null))
                        .catch((error) => {
                          console.error('Error updating default workflow', error);
                          setErrorMessage('The default workflow could not be saved.');
                        });
                    }}
                    emptyLabel="No reusable workflows"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

    </div>
  );
};
