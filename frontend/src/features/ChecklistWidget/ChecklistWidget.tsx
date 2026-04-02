import React, { useEffect, useMemo, useState } from 'react';
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Check, Plus } from 'lucide-react';
import type { ChecklistWidgetConfig, KanbanTaskEntity } from '../../types/widget';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ChecklistItemRow } from './ChecklistItemRow';
import { normalizeChecklistConfig, reorderChecklistItems } from './checklistUtils';
import { canToggleTaskCompletionWithSources, isTaskCompletedWithSources } from '../tasks/taskWorkflowUtils';
import { createWorkflowDefinitionsById } from '../workflows/workflowDefinition';
import type { WorkflowEntity } from '../../types/workflow';

interface ChecklistWidgetProps {
  widgetId: string;
  config: unknown;
  onConfigChange: (config: ChecklistWidgetConfig) => void;
}

interface ChecklistWidgetSettingsProps {
  config: unknown;
  onConfigChange: (config: ChecklistWidgetConfig) => void;
}

const EMPTY_TASKS: KanbanTaskEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];

const isTaskDueToday = (task: KanbanTaskEntity): boolean => {
  if (!task.due_date) {
    return false;
  }

  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return task.due_date === todayIso;
};

export const ChecklistWidgetSettings: React.FC<ChecklistWidgetSettingsProps> = ({
  config,
  onConfigChange,
}) => {
  const checklistConfig = useMemo(() => normalizeChecklistConfig(config), [config]);

  return (
    <div className="space-y-4">
      <div
        className="rounded-[1.25rem] border p-4"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={checklistConfig.showTodayTasks}
            onChange={(event) => onConfigChange({
              ...checklistConfig,
              showTodayTasks: event.target.checked,
            })}
            className="mt-1"
          />
          <span>
            <span className="block text-sm font-bold text-[var(--text-primary)]">
              Show tasks due today
            </span>
            <span className="mt-1 block text-sm text-[var(--text-secondary)]">
              Adds today&apos;s due tasks from your boards to the checklist view.
            </span>
          </span>
        </label>
      </div>
    </div>
  );
};

export const ChecklistWidget: React.FC<ChecklistWidgetProps> = ({
  widgetId,
  config,
  onConfigChange,
}) => {
  void widgetId;

  const checklistConfig = useMemo(() => normalizeChecklistConfig(config), [config]);
  const [newItemLabel, setNewItemLabel] = useState('');
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceWidgets = useWorkspaceStore((state) => {
    if (!activeWorkspaceId) {
      return [];
    }

    return state.workspaces.find((workspace) => workspace.id === activeWorkspaceId)?.widgets ?? [];
  });
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const tasksLoading = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const updateTask = useTaskStore((state) => state.updateTask);
  const workflowDefinitionsById = useMemo(
    () => createWorkflowDefinitionsById(workspaceWorkflows, workspaceWidgets),
    [workspaceWidgets, workspaceWorkflows],
  );
  const workflowSources = useMemo(
    () => ({ workflowDefinitionsById }),
    [workflowDefinitionsById],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  useEffect(() => {
    if (!activeWorkspaceId || !checklistConfig.showTodayTasks) {
      return;
    }

    void loadWorkspaceTasks(activeWorkspaceId);
  }, [activeWorkspaceId, checklistConfig.showTodayTasks, loadWorkspaceTasks]);

  const todayTasks = useMemo(
    () => checklistConfig.showTodayTasks
      ? workspaceTasks.filter((task) => isTaskDueToday(task))
      : [],
    [checklistConfig.showTodayTasks, workspaceTasks],
  );
  const isTodayTasksLoading = checklistConfig.showTodayTasks && activeWorkspaceId && (tasksLoading || !tasksLoaded);

  const totalItems = checklistConfig.items.length + todayTasks.length;
  const completedItems = checklistConfig.items.filter((item) => item.completed).length
    + todayTasks.filter((task) => isTaskCompletedWithSources(task, workflowSources)).length;
  const completionRatio = totalItems > 0 ? completedItems / totalItems : 0;

  const updateItems = (
    updater: (items: ChecklistWidgetConfig['items']) => ChecklistWidgetConfig['items'],
  ) => {
    onConfigChange({
      ...checklistConfig,
      items: updater(checklistConfig.items),
    });
  };

  const createItem = () => {
    const label = newItemLabel.trim();
    if (!label) {
      return;
    }

    updateItems((items) => [
      ...items,
      {
        id: crypto.randomUUID(),
        label,
        completed: false,
      },
    ]);
    setNewItemLabel('');
  };

  const clearCompleted = () => {
    updateItems((items) => items.filter((item) => !item.completed));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;
    if (activeData?.type !== 'checklist-item' || !activeData.itemId) {
      return;
    }

    const sourceItemId = String(activeData.itemId);
    const targetIndex = overData?.type === 'checklist-item'
      ? Number(overData.index ?? -1)
      : Number(overData?.itemIndex ?? -1);

    if (targetIndex < 0) {
      return;
    }

    updateItems((items) => reorderChecklistItems(items, sourceItemId, targetIndex));
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section
          className="rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Progress
              </p>
              <h3 className="mt-1 text-2xl font-black text-[var(--text-primary)]">
                {completedItems}/{totalItems}
              </h3>
            </div>
            <button
              type="button"
              onClick={clearCompleted}
              disabled={completedItems === 0}
              className="rounded-xl px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear Done
            </button>
          </div>

          <div className="mt-4 h-3 overflow-hidden rounded-full bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${completionRatio * 100}%`,
                background: 'linear-gradient(90deg, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85))',
              }}
            />
          </div>
        </section>

        <section
          className="rounded-[1.5rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
        >
          <div className="flex items-center gap-2">
            <input
              value={newItemLabel}
              onChange={(event) => setNewItemLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  createItem();
                }
              }}
              placeholder="Add a checklist item"
              className="flex-1 rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.56)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
            />
            <button
              type="button"
              onClick={createItem}
              className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)] text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.82)]"
              aria-label="Add item"
            >
              <Plus size={18} />
            </button>
          </div>
        </section>

        <section
          className="min-h-0 flex-1 overflow-hidden rounded-[1.5rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="custom-scrollbar flex h-full min-h-0 flex-col gap-2 overflow-x-hidden overflow-y-auto pr-1">
            {isTodayTasksLoading ? (
              <div
                className="rounded-[1.25rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
                style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.04)' }}
              >
                Loading today&apos;s tasks...
              </div>
            ) : null}

            {todayTasks.length > 0 ? (
              <>
                <div className="px-1 pb-1 pt-1 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                  Due Today
                </div>
                {todayTasks.map((task) => {
                  const completed = isTaskCompletedWithSources(task, workflowSources);
                  const canToggleCompleted = canToggleTaskCompletionWithSources(task, workflowSources);
                  return (
                    <div
                      key={task.id}
                      className="flex items-center gap-3 rounded-[1.25rem] border px-3 py-3"
                      style={{
                        borderColor: completed
                          ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)'
                          : 'var(--surface-border)',
                        background: completed
                          ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)'
                          : 'rgba(255,255,255,0.04)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeWorkspaceId || !canToggleCompleted) {
                            return;
                          }

                          void updateTask(activeWorkspaceId, task.id, { completed: !completed });
                        }}
                        className={[
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-45',
                          completed ? 'text-[var(--text-primary)]' : 'text-transparent',
                        ].join(' ')}
                        style={{
                          borderColor: completed
                            ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)'
                            : 'var(--surface-border)',
                          background: completed
                            ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)'
                            : 'transparent',
                        }}
                        disabled={!canToggleCompleted}
                        aria-label={completed ? 'Mark as pending' : 'Mark as complete'}
                      >
                        <Check size={14} strokeWidth={3} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={['text-sm font-semibold text-[var(--text-primary)]', completed ? 'line-through opacity-60' : ''].join(' ')}>
                          {task.title}
                        </p>
                        <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                          Task
                        </p>
                      </div>
                    </div>
                  );
                })}
              </>
            ) : null}

            {checklistConfig.items.length > 0 ? (
              checklistConfig.items.map((item, index) => (
                <ChecklistItemRow
                  key={item.id}
                  item={item}
                  index={index}
                  onToggle={(itemId) => {
                    updateItems((items) => items.map((currentItem) => (
                      currentItem.id === itemId
                        ? { ...currentItem, completed: !currentItem.completed }
                        : currentItem
                    )));
                  }}
                  onLabelChange={(itemId, nextLabel) => {
                    updateItems((items) => items.map((currentItem) => (
                      currentItem.id === itemId
                        ? { ...currentItem, label: nextLabel }
                        : currentItem
                    )));
                  }}
                  onLabelCommit={(itemId, nextLabel) => {
                    const trimmedLabel = nextLabel.trim();
                    if (!trimmedLabel) {
                      updateItems((items) => items.filter((currentItem) => currentItem.id !== itemId));
                      return;
                    }

                    updateItems((items) => items.map((currentItem) => (
                      currentItem.id === itemId
                        ? { ...currentItem, label: trimmedLabel }
                        : currentItem
                    )));
                  }}
                  onDelete={(itemId) => {
                    updateItems((items) => items.filter((currentItem) => currentItem.id !== itemId));
                  }}
                />
              ))
            ) : null}

            {checklistConfig.items.length === 0 && todayTasks.length === 0 ? (
              <div className="flex h-full min-h-[180px] items-center justify-center rounded-[1.25rem] border border-dashed border-[var(--surface-border)] px-6 text-center">
                <div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">No items yet</p>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                    Add your first task above and start checking progress here.
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <style>{`
          .custom-scrollbar::-webkit-scrollbar { width: 5px; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
        `}</style>
      </div>
    </DndContext>
  );
};
