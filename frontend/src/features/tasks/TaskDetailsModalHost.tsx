import React, { useEffect, useMemo, useState } from 'react';
import type { KanbanTaskTag, TaskEntity, WidgetInstance } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import type { InitiativeEntity, TaskTimeEntryEntity } from '../../types/temporal';
import { useTaskStore } from '../../store/useTaskStore';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useTagStore } from '../../store/useTagStore';
import { deriveInitiativePresentations } from '../epics/initiativePresentation';
import { createWorkflowDefinitionsById } from '../workflows/workflowDefinition';
import { TaskDetailsModal } from './TaskDetailsModal';

const EMPTY_TASKS: TaskEntity[] = [];
const EMPTY_TAGS: KanbanTaskTag[] = [];
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];
const EMPTY_INITIATIVES: InitiativeEntity[] = [];
const EMPTY_TIME_ENTRIES: TaskTimeEntryEntity[] = [];
const EMPTY_WIDGETS: WidgetInstance[] = [];

export const TaskDetailsModalHost: React.FC = () => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const openedTaskId = useWorkspaceUIStore((state) => state.openedTaskId);
  const taskCreationDraft = useWorkspaceUIStore((state) => state.taskCreationDraft);
  const closeTaskDetails = useWorkspaceUIStore((state) => state.closeTaskDetails);
  const openEpicCreateFromTask = useWorkspaceUIStore((state) => state.openEpicCreateFromTask);
  const openEpicEditFromTask = useWorkspaceUIStore((state) => state.openEpicEditFromTask);
  const openTaskTypeModal = useWorkspaceUIStore((state) => state.openTaskTypeModal);
  const pendingTaskInitiativeSelection = useWorkspaceUIStore((state) => state.pendingTaskInitiativeSelection);
  const setPendingTaskInitiativeSelection = useWorkspaceUIStore((state) => state.setPendingTaskInitiativeSelection);
  const pendingTaskTypeSelection = useWorkspaceUIStore((state) => state.pendingTaskTypeSelection);
  const setPendingTaskTypeSelection = useWorkspaceUIStore((state) => state.setPendingTaskTypeSelection);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workspaceWidgets = useWorkspaceStore((state) => {
    if (!activeWorkspaceId) {
      return EMPTY_WIDGETS;
    }

    return state.workspaces.find((workspace) => workspace.id === activeWorkspaceId)?.widgets ?? EMPTY_WIDGETS;
  });
  const workspaceInitiatives = useInitiativeStore((state) => activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES);
  const updateTask = useTaskStore((state) => state.updateTask);
  const createTask = useTaskStore((state) => state.createTask);
  const loadRecentTaskTimeline = useCalendarStore((state) => state.loadRecentTaskTimeline);
  const ensureTrackerBootstrap = useCalendarStore((state) => state.ensureTrackerBootstrap);
  const createTimeEntry = useCalendarStore((state) => state.createTimeEntry);
  const updateTimeEntry = useCalendarStore((state) => state.updateTimeEntry);
  const deleteTimeEntry = useCalendarStore((state) => state.deleteTimeEntry);
  const activeTimeEntry = useCalendarStore((state) => activeWorkspaceId ? (state.activeTimeEntryByWorkspace[activeWorkspaceId] ?? null) : null);
  const setTrackerActiveTaskId = useWorkspaceUIStore((state) => state.setTrackerActiveTaskId);
  const workspaceStoreTags = useTagStore((state) => activeWorkspaceId ? (state.tagsByWorkspace[activeWorkspaceId] ?? EMPTY_TAGS) : EMPTY_TAGS);
  const tagsLoaded = useTagStore((state) => activeWorkspaceId ? (state.tagsLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTags = useTagStore((state) => state.loadWorkspaceTags);
  const createTag = useTagStore((state) => state.createTag);
  const deleteTagFromStore = useTagStore((state) => state.deleteTag);
  const [recentTimeEntries, setRecentTimeEntries] = useState<TaskTimeEntryEntity[]>(EMPTY_TIME_ENTRIES);
  const workflowDefinitionsById = useMemo(
    () => createWorkflowDefinitionsById(workspaceWorkflows, workspaceWidgets),
    [workspaceWidgets, workspaceWorkflows],
  );
  const modalWorkflows = useMemo<WorkflowEntity[]>(() => {
    const syntheticBoards = workspaceWidgets
      .filter((widget): widget is WidgetInstance => widget.type === 'kanban')
      .filter((board) => !workspaceWorkflows.some((workflow) => workflow.id === board.id))
      .map((board) => {
        const workflowDefinition = workflowDefinitionsById.get(board.id);
        const createdAt = new Date().toISOString();
        return {
          id: board.id,
          workspace_id: activeWorkspaceId ?? '',
          name: board.name,
          mode: 'implicit',
          states: workflowDefinition
            ? workflowDefinition.columnOrder.map((stateId, index) => {
              const state = workflowDefinition.columns[stateId];
              return {
                id: state.id,
                workflow_id: board.id,
                name: state.title,
                color: state.color,
                position: index,
                category: state.kind,
                created_at: createdAt,
                updated_at: createdAt,
              };
            })
            : [],
          transitions: [],
          created_at: createdAt,
          updated_at: createdAt,
        } satisfies WorkflowEntity;
      });

    return [...workspaceWorkflows, ...syntheticBoards];
  }, [activeWorkspaceId, workflowDefinitionsById, workspaceWidgets, workspaceWorkflows]);

  const task = useMemo(
    () => (openedTaskId ? workspaceTasks.find((item) => item.id === openedTaskId) ?? null : null),
    [openedTaskId, workspaceTasks],
  );
  const draftTask = useMemo<TaskEntity | null>(() => {
    if (!activeWorkspaceId || !taskCreationDraft) {
      return null;
    }

    const workflowId = taskCreationDraft.workflow_id?.trim() ?? '';
    const workflowDefinition = workflowId ? workflowDefinitionsById.get(workflowId) ?? null : null;
    const initialStateId = taskCreationDraft.current_state_id?.trim() ?? workflowDefinition?.columnOrder[0] ?? '';
    const createdAt = new Date().toISOString();

    return {
      id: `draft-${workflowId || 'task'}-${createdAt}`,
      workspace_id: activeWorkspaceId,
      board_widget_id: workflowId,
      column_id: initialStateId,
      current_state_id: initialStateId,
      workflow_id: workflowId,
      task_type_id: taskCreationDraft.task_type_id ?? null,
      initiative_id: taskCreationDraft.initiative_id ?? null,
      allowed_transition_state_ids: [],
      title: taskCreationDraft.title ?? '',
      description: taskCreationDraft.description ?? '',
      completed: false,
      completed_at: null,
      due_date: taskCreationDraft.due_date ?? null,
      tags: taskCreationDraft.tags ?? [],
      estimate_minutes: taskCreationDraft.estimate_minutes ?? null,
      tracked_minutes: 0,
      workflow: workflowDefinition
        ? {
          id: workflowId,
          column_order: workflowDefinition.columnOrder,
          columns: workflowDefinition.columns,
          completion_mode: workflowDefinition.completionMode,
        }
        : {
          id: workflowId,
          column_order: [],
          columns: {},
          completion_mode: 'manual',
        },
      position: 0,
      created_at: createdAt,
      updated_at: createdAt,
    };
  }, [activeWorkspaceId, taskCreationDraft, workflowDefinitionsById]);
  const availableTags = useMemo(
    () => {
      const merged = new Map<string, KanbanTaskTag>();
      for (const candidate of [...workspaceStoreTags, ...workspaceTasks.flatMap((item) => item.tags)]) {
        const key = candidate.label.trim().toLowerCase();
        if (!key || merged.has(key)) continue;
        merged.set(key, candidate);
      }
      return [...merged.values()];
    },
    [workspaceTasks, workspaceStoreTags],
  );
  const presentedInitiatives = useMemo(
    () => deriveInitiativePresentations(workspaceInitiatives, workspaceTasks),
    [workspaceInitiatives, workspaceTasks],
  );

  useEffect(() => {
    if (activeWorkspaceId && !tagsLoaded) {
      void loadWorkspaceTags(activeWorkspaceId);
    }
  }, [activeWorkspaceId, tagsLoaded, loadWorkspaceTags]);

  useEffect(() => {
    if (openedTaskId && !task) {
      closeTaskDetails();
    }
  }, [closeTaskDetails, openedTaskId, task]);

  useEffect(() => {
    if (!activeWorkspaceId || !task || taskCreationDraft) {
      return;
    }

    let cancelled = false;
    void loadRecentTaskTimeline(activeWorkspaceId, task.id)
      .then((entries) => {
        if (!cancelled) {
          setRecentTimeEntries(entries);
        }
      })
      .catch((error) => {
        console.error('Error cargando timeline reciente', error);
        if (!cancelled) {
          setRecentTimeEntries(EMPTY_TIME_ENTRIES);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeWorkspaceId, loadRecentTaskTimeline, task, taskCreationDraft]);

  useEffect(() => {
    if (!activeWorkspaceId || !task || taskCreationDraft) {
      return;
    }

    void ensureTrackerBootstrap(activeWorkspaceId);
  }, [activeWorkspaceId, ensureTrackerBootstrap, task, taskCreationDraft]);

  const activeTask = task ?? draftTask;
  const isCreating = Boolean(taskCreationDraft && draftTask);
  const preferredInitiativeId = useMemo(() => {
    if (!pendingTaskInitiativeSelection) {
      return null;
    }

    if (isCreating && pendingTaskInitiativeSelection.forTaskDraft) {
      return pendingTaskInitiativeSelection.initiativeId;
    }

    if (!isCreating && task && pendingTaskInitiativeSelection.taskId === task.id) {
      return pendingTaskInitiativeSelection.initiativeId;
    }

    return null;
  }, [isCreating, pendingTaskInitiativeSelection, task]);

  const preferredTaskTypeId = useMemo(() => {
    if (!pendingTaskTypeSelection) {
      return null;
    }

    if (isCreating && pendingTaskTypeSelection.forTaskDraft) {
      return pendingTaskTypeSelection.taskTypeId;
    }

    if (!isCreating && task && pendingTaskTypeSelection.taskId === task.id) {
      return pendingTaskTypeSelection.taskTypeId;
    }

    return null;
  }, [isCreating, pendingTaskTypeSelection, task]);

  if (!activeWorkspaceId) {
    return null;
  }
  const handleDeleteTimeEntry = async (entryId: string) => {
    if (!task) {
      return;
    }

    await deleteTimeEntry(activeWorkspaceId, entryId);
    const entries = await loadRecentTaskTimeline(activeWorkspaceId, task.id);
    setRecentTimeEntries(entries);
  };

  const handleStartTimeTracking = async (taskId: string) => {
    setTrackerActiveTaskId(taskId);
    await createTimeEntry(activeWorkspaceId, {
      taskId,
      started_at: new Date().toISOString(),
      ended_at: null,
      source: 'tracker',
      notes: '',
      metadata: {},
    });

    const entries = await loadRecentTaskTimeline(activeWorkspaceId, taskId);
    setRecentTimeEntries(entries);
  };

  const handlePauseTimeTracking = async (entryId: string) => {
    const pausedTaskId = activeTimeEntry?.task_id ?? task?.id ?? null;
    await updateTimeEntry(activeWorkspaceId, entryId, {
      ended_at: new Date().toISOString(),
    });

    if (pausedTaskId) {
      const entries = await loadRecentTaskTimeline(activeWorkspaceId, pausedTaskId);
      setRecentTimeEntries(entries);
    }
  };

  const handleDeleteAvailableTag = async (tagToDelete: KanbanTaskTag) => {
    const normalizedLabel = tagToDelete.label.trim().toLowerCase();
    if (!normalizedLabel || !activeWorkspaceId) return;

    await deleteTagFromStore(activeWorkspaceId, tagToDelete.id, tagToDelete.label);

    const affectedTasks = workspaceTasks.filter((workspaceTask) =>
      workspaceTask.tags.some((tag) => tag.label.trim().toLowerCase() === normalizedLabel));

    await Promise.all(affectedTasks.map((workspaceTask) => updateTask(activeWorkspaceId, workspaceTask.id, {
      tags: workspaceTask.tags.filter((tag) => tag.label.trim().toLowerCase() !== normalizedLabel),
    })));
  };

  return (
    <TaskDetailsModal
      isOpen={activeTask !== null}
      task={activeTask}
      isCreating={isCreating}
      availableTaskTypes={workspaceTaskTypes}
      availableWorkflows={modalWorkflows}
      availableInitiatives={presentedInitiatives}
      recentTimeEntries={activeWorkspaceId && task ? recentTimeEntries : EMPTY_TIME_ENTRIES}
      activeTimeEntry={activeTimeEntry}
      availableTags={availableTags.length > 0 ? availableTags : EMPTY_TAGS}
      preferredInitiativeId={preferredInitiativeId}
      preferredTaskTypeId={preferredTaskTypeId}
      onClose={closeTaskDetails}
      onConsumePreferredInitiative={() => setPendingTaskInitiativeSelection(null)}
      onConsumePreferredTaskType={() => setPendingTaskTypeSelection(null)}
      onOpenEpicCreate={() => {
        openEpicCreateFromTask({
          sourceTaskId: task?.id ?? null,
          forTaskDraft: isCreating,
        });
      }}
      onOpenEpicEdit={(initiativeId) => {
        openEpicEditFromTask(initiativeId, {
          sourceTaskId: task?.id ?? null,
          forTaskDraft: isCreating,
        });
      }}
      onOpenTaskTypeManage={() => {
        openTaskTypeModal({
          sourceTaskId: task?.id ?? null,
          forTaskDraft: isCreating,
        });
      }}
      onCreate={async (payload) => {
        await createTask(activeWorkspaceId, payload);
      }}
      onSave={(taskId, patch) => {
        void updateTask(activeWorkspaceId, taskId, patch);
      }}
      onStartTimeTracking={handleStartTimeTracking}
      onPauseTimeTracking={handlePauseTimeTracking}
      onDeleteTimeEntry={(entryId) => {
        void handleDeleteTimeEntry(entryId);
      }}
      onTagCreated={(tag) => {
        if (activeWorkspaceId) void createTag(activeWorkspaceId, tag);
      }}
      onDeleteAvailableTag={(tag) => {
        void handleDeleteAvailableTag(tag);
      }}
    />
  );
};
