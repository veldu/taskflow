import React, { useEffect, useMemo } from 'react';
import { EpicModal } from './EpicModal';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useTaskStore } from '../../store/useTaskStore';
import type { InitiativeEntity } from '../../types/temporal';
import type { TaskEntity } from '../../types/widget';
import { deriveInitiativePresentations } from './initiativePresentation';

const EMPTY_INITIATIVES: InitiativeEntity[] = [];
const EMPTY_TASKS: TaskEntity[] = [];

export const EpicModalHost: React.FC = () => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const epicModalState = useWorkspaceUIStore((state) => state.epicModalState);
  const closeEpicModal = useWorkspaceUIStore((state) => state.closeEpicModal);
  const openTaskDetailsFromEpic = useWorkspaceUIStore((state) => state.openTaskDetailsFromEpic);

  const setPendingTaskInitiativeSelection = useWorkspaceUIStore((state) => state.setPendingTaskInitiativeSelection);
  const workspaceInitiatives = useInitiativeStore((state) => activeWorkspaceId ? (state.initiativesByWorkspace[activeWorkspaceId] ?? EMPTY_INITIATIVES) : EMPTY_INITIATIVES);
  const workspaceTasks = useTaskStore((state) => activeWorkspaceId ? (state.tasksByWorkspace[activeWorkspaceId] ?? EMPTY_TASKS) : EMPTY_TASKS);
  const tasksLoaded = useTaskStore((state) => activeWorkspaceId ? (state.tasksLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const updateTask = useTaskStore((state) => state.updateTask);
  const createInitiative = useInitiativeStore((state) => state.createInitiative);
  const updateInitiative = useInitiativeStore((state) => state.updateInitiative);
  const deleteInitiative = useInitiativeStore((state) => state.deleteInitiative);
  const presentedInitiatives = useMemo(
    () => deriveInitiativePresentations(workspaceInitiatives, workspaceTasks),
    [workspaceInitiatives, workspaceTasks],
  );

  const activeInitiative = useMemo(
    () => epicModalState?.mode === 'edit'
      ? (presentedInitiatives.find((initiative) => initiative.id === epicModalState.initiativeId) ?? null)
      : null,
    [epicModalState, presentedInitiatives],
  );
  const relatedTasks = useMemo(
    () => activeInitiative
      ? workspaceTasks.filter((task) => task.initiative_id === activeInitiative.id)
      : [],
    [activeInitiative, workspaceTasks],
  );

  const linkableTasks = useMemo(
    () => workspaceTasks.filter((task) => task.initiative_id === null && !task.completed),
    [workspaceTasks],
  );

  useEffect(() => {
    if (epicModalState?.mode === 'edit' && !activeInitiative) {
      closeEpicModal();
    }
  }, [activeInitiative, closeEpicModal, epicModalState]);

  useEffect(() => {
    if (!activeWorkspaceId || !epicModalState || tasksLoaded) return;
    void loadWorkspaceTasks(activeWorkspaceId);
  }, [activeWorkspaceId, epicModalState, tasksLoaded, loadWorkspaceTasks]);

  if (!activeWorkspaceId || !epicModalState) {
    return null;
  }

  return (
    <EpicModal
      key={`${epicModalState.mode}:${activeInitiative?.id ?? 'new'}`}
      isOpen={Boolean(epicModalState)}
      mode={epicModalState.mode}
      initiative={activeInitiative}
      relatedTasks={relatedTasks}
      linkableTasks={linkableTasks}
      onLinkTask={(taskId) => {
        if (!activeWorkspaceId || !activeInitiative) return;
        void updateTask(activeWorkspaceId, taskId, { initiative_id: activeInitiative.id });
      }}
      onUnlinkTask={(taskId) => {
        if (!activeWorkspaceId) return;
        void updateTask(activeWorkspaceId, taskId, { initiative_id: null });
      }}
      onClose={closeEpicModal}
      onCreate={async ({ taskIdsToLink, ...epicPayload }) => {
        const createdInitiative = await createInitiative(activeWorkspaceId, epicPayload);
        if (taskIdsToLink.length > 0) {
          await Promise.all(
            taskIdsToLink.map((taskId) =>
              updateTask(activeWorkspaceId, taskId, { initiative_id: createdInitiative.id }),
            ),
          );
        }
        if (epicModalState.sourceTaskId || epicModalState.forTaskDraft) {
          setPendingTaskInitiativeSelection({
            initiativeId: createdInitiative.id,
            taskId: epicModalState.sourceTaskId,
            forTaskDraft: epicModalState.forTaskDraft,
          });
        }
        closeEpicModal();
      }}
      onSave={async (initiativeId, payload) => {
        await updateInitiative(activeWorkspaceId, initiativeId, payload);
        closeEpicModal();
      }}
      onDelete={async (initiativeId) => {
        await deleteInitiative(activeWorkspaceId, initiativeId);
        closeEpicModal();
      }}
      onOpenTask={(taskId) => {
        openTaskDetailsFromEpic(taskId);
      }}
    />
  );
};
