import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { KanbanTaskEntity, TaskListWidgetConfig } from '../../types/widget';
import { AlertModal } from '../../components/ui/AlertModal';
import { TaskListActiveChips } from './TaskListActiveChips';
import { TaskListFilterPanel } from './TaskListFilterPanel';
import { TaskListRow } from './TaskListRow';
import { TaskListToolbar } from './TaskListToolbar';
import { useTaskListViewModel } from './useTaskListViewModel';

interface TaskListWidgetProps {
  config?: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
}

export const TaskListWidget: React.FC<TaskListWidgetProps> = ({ config, onConfigChange }) => {
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<KanbanTaskEntity | null>(null);
  const {
    activeWorkspaceId,
    activeFilterChips,
    activeWidgetFilterCount,
    canCreateTask,
    clearAllTaskListFilters,
    clearWidgetFilters,
    deleteTask,
    exactStateOptions,
    filteredTasks,
    handleOpenCreateTask,
    handleToggleTaskComplete,
    initiativeById,
    initiativeOptions,
    isWorkspaceDataLoading,
    openTaskDetails,
    setExactStateFilter,
    setTaskFocusFilter,
    setTaskSearchQuery,
    stateTypeOptions,
    tagOptions,
    taskListConfig,
    taskSearchQuery,
    taskTypeById,
    taskTypeOptions,
    toggleStateTypeFilter,
    toggleTagFilter,
    toggleInitiativeFilter,
    toggleTaskTypeFilter,
    toggleWorkflowFilter,
    updateConfig,
    updateFilters,
    workflowDefinitionsById,
    workflowLabelById,
    workflowOptions,
  } = useTaskListViewModel({
    config,
    onConfigChange,
  });

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {isWorkspaceDataLoading ? (
        <div
          className="rounded-[1.35rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          Loading workspace tasks...
        </div>
      ) : null}

      <TaskListToolbar
        activeWidgetFilterCount={activeWidgetFilterCount}
        canCreateTask={canCreateTask}
        filterPanel={isFilterPanelOpen ? (
          <TaskListFilterPanel
            filters={taskListConfig.filters}
            onSetCompletion={(completion) => updateFilters({ completion })}
            onSetDate={(date) => updateFilters({ date })}
            onSetExactState={setExactStateFilter}
            onSetInitiativeIds={(initiativeIds) => updateFilters({ initiativeIds })}
            onSetStateTypes={(stateTypes) => updateFilters({ stateTypes })}
            onSetTagIds={(tagIds) => updateFilters({ tagIds })}
            onSetTaskTypeIds={(taskTypeIds) => updateFilters({ taskTypeIds })}
            onSetWorkflowIds={(workflowIds) => updateFilters({ workflowIds })}
            onToggleInitiative={toggleInitiativeFilter}
            onToggleStateType={toggleStateTypeFilter}
            onToggleTag={toggleTagFilter}
            onToggleTaskType={toggleTaskTypeFilter}
            onToggleWorkflow={toggleWorkflowFilter}
            exactStateOptions={exactStateOptions}
            initiativeOptions={initiativeOptions}
            stateTypeOptions={stateTypeOptions}
            tagOptions={tagOptions}
            taskTypeOptions={taskTypeOptions}
            workflowOptions={workflowOptions}
          />
        ) : null}
        isFilterPanelOpen={isFilterPanelOpen}
        onClearWidgetFilters={clearWidgetFilters}
        onOpenCreateTask={handleOpenCreateTask}
        onSearchChange={setTaskSearchQuery}
        onSortChange={(sort) => updateConfig({ sort })}
        onToggleFilters={() => setIsFilterPanelOpen((current) => !current)}
        sort={taskListConfig.sort}
        taskSearchQuery={taskSearchQuery}
      />

      <TaskListActiveChips
        chips={activeFilterChips}
        onClearAll={clearAllTaskListFilters}
      />

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="space-y-2">
        {filteredTasks.length === 0 ? (
          <div
            className="rounded-[1.35rem] border border-dashed p-6 text-sm text-[var(--text-secondary)]"
            style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
          >
            No tasks match this view.
          </div>
        ) : (
          filteredTasks.map((task) => (
            <TaskListRow
              key={task.id}
              display={taskListConfig.display}
              onDeleteTask={setTaskToDelete}
              onOpenTaskDetails={openTaskDetails}
              onSetTaskFocusFilter={setTaskFocusFilter}
              onToggleTaskComplete={handleToggleTaskComplete}
              task={task}
              taskType={task.task_type_id ? taskTypeById.get(task.task_type_id) ?? null : null}
              initiative={task.initiative_id ? initiativeById.get(task.initiative_id) ?? null : null}
              workflowDefinitionsById={workflowDefinitionsById}
              workflowLabel={workflowLabelById.get(task.workflow_id) ?? 'Workflow'}
            />
          ))
        )}
        </div>
      </div>

      <AlertModal
        isOpen={taskToDelete !== null}
        overlayScale={1}
        onClose={() => setTaskToDelete(null)}
        onConfirm={async () => {
          if (!taskToDelete || !deleteTask) return;
          setTaskToDelete(null);
          await deleteTask(taskToDelete.id);
        }}
        title="Delete task?"
        description={taskToDelete ? `"${taskToDelete.title}" will be permanently deleted.` : ''}
        confirmLabel="Delete task"
        variant="danger"
        Icon={Trash2}
      />
    </div>
  );
};
