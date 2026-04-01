import React, { useMemo, useState } from 'react';
import type { TaskListWidgetConfig } from '../../types/widget';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { TaskListActiveChips } from './TaskListActiveChips';
import { TaskListFilterPanel } from './TaskListFilterPanel';
import { TaskListQuickCreate } from './TaskListQuickCreate';
import { TaskListRow } from './TaskListRow';
import { TaskListToolbar } from './TaskListToolbar';
import { useTaskListViewModel } from './useTaskListViewModel';

interface TaskListWidgetProps {
  config?: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
}

const EMPTY_INITIATIVES: ReturnType<typeof useInitiativeStore.getState>['initiativesByWorkspace'][string] = [];

export const TaskListWidget: React.FC<TaskListWidgetProps> = ({ config, onConfigChange }) => {
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const activeWorkspaceIdFromStore = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaceInitiatives = useInitiativeStore((state) =>
    activeWorkspaceIdFromStore
      ? (state.initiativesByWorkspace[activeWorkspaceIdFromStore] ?? EMPTY_INITIATIVES)
      : EMPTY_INITIATIVES,
  );
  const initiativeLabelById = useMemo(
    () => new Map(workspaceInitiatives.map((initiative) => [initiative.id, initiative.title])),
    [workspaceInitiatives],
  );
  const {
    activeWorkspaceId,
    activeFilterChips,
    activeWidgetFilterCount,
    canCreateTask,
    clearAllFilters,
    clearWidgetFilters,
    createDestinationOptions,
    createTitle,
    exactStateOptions,
    filteredCreateTaskTypeId,
    filteredTasks,
    handleCreateTask,
    handleToggleTaskComplete,
    hasAnyActiveFilters,
    isWorkspaceDataLoading,
    openTaskDetails,
    selectedCreateTaskTypeId,
    selectedCreateWorkflowId,
    selectedWorkflowId,
    setCreateTitle,
    setExactStateFilter,
    setSelectedCreateTaskTypeId,
    setSelectedCreateWorkflowId,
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
    <div className="h-full space-y-3">
      {isWorkspaceDataLoading ? (
        <div
          className="rounded-[1.35rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          Loading workspace tasks...
        </div>
      ) : null}

      <TaskListQuickCreate
        canCreateTask={canCreateTask}
        createDestinationOptions={createDestinationOptions}
        createTitle={createTitle}
        filteredCreateTaskTypeId={filteredCreateTaskTypeId}
        onCreate={handleCreateTask}
        onCreateTitleChange={setCreateTitle}
        onSelectedTaskTypeIdChange={setSelectedCreateTaskTypeId}
        onSelectedWorkflowIdChange={setSelectedCreateWorkflowId}
        selectedCreateTaskTypeId={selectedCreateTaskTypeId}
        selectedCreateWorkflowId={selectedCreateWorkflowId}
        taskTypeOptions={taskTypeOptions}
      />

      <TaskListToolbar
        activeWidgetFilterCount={activeWidgetFilterCount}
        filterPanel={isFilterPanelOpen ? (
          <TaskListFilterPanel
            filters={taskListConfig.filters}
            onClearWidgetFilters={clearWidgetFilters}
            onSetCompletion={(completion) => updateFilters({ completion })}
            onSetDate={(date) => updateFilters({ date })}
            onSetExactState={setExactStateFilter}
            onToggleStateType={toggleStateTypeFilter}
            onToggleTag={toggleTagFilter}
            onToggleTaskType={toggleTaskTypeFilter}
            onToggleWorkflow={toggleWorkflowFilter}
            exactStateOptions={exactStateOptions}
            selectedWorkflowId={selectedWorkflowId}
            stateTypeOptions={stateTypeOptions}
            tagOptions={tagOptions}
            taskTypeOptions={taskTypeOptions}
            workflowOptions={workflowOptions}
          />
        ) : null}
        hasAnyActiveFilters={hasAnyActiveFilters}
        isFilterPanelOpen={isFilterPanelOpen}
        onClearFilters={clearAllFilters}
        onSearchChange={setTaskSearchQuery}
        onSortChange={(sort) => updateConfig({ sort })}
        onToggleFilters={() => setIsFilterPanelOpen((current) => !current)}
        sort={taskListConfig.sort}
        taskCount={filteredTasks.length}
        taskSearchQuery={taskSearchQuery}
      />

      <TaskListActiveChips chips={activeFilterChips} />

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
              onOpenTaskDetails={openTaskDetails}
              onSetTaskFocusFilter={setTaskFocusFilter}
              onToggleTaskComplete={handleToggleTaskComplete}
              task={task}
              taskType={task.task_type_id ? taskTypeById.get(task.task_type_id) ?? null : null}
              initiativeLabel={task.initiative_id ? (initiativeLabelById.get(task.initiative_id) ?? null) : null}
              workflowDefinitionsById={workflowDefinitionsById}
              workflowLabel={workflowLabelById.get(task.workflow_id) ?? 'Workflow'}
            />
          ))
        )}
      </div>
    </div>
  );
};
