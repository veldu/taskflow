import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { clampWorkspaceZoom } from '../features/workspace/workspaceZoom';

export type WorkspaceTaskFocusFilter =
  | {
    type: 'workflow';
    value: string;
    label: string;
  }
  | {
    type: 'state';
    value: string;
    label: string;
  }
  | {
    type: 'tag';
    value: string;
    label: string;
  };

type WorkspaceUIStore = {
  focusedWidgetId: string | null;
  viewportTargetWidgetId: string | null;
  workspaceZoom: number;
  lastActiveWorkspaceId: string | null;
  recentWorkspaceIds: string[];
  openedTaskId: string | null;
  taskSearchQuery: string;
  taskFocusFilter: WorkspaceTaskFocusFilter | null;
  trackerActiveTaskId: string | null;
  setFocusedWidgetId: (id: string | null) => void;
  setViewportTargetWidgetId: (id: string | null) => void;
  setWorkspaceZoom: (zoom: number) => void;
  setLastActiveWorkspaceId: (id: string | null) => void;
  registerOpenedWorkspace: (workspaceId: string) => void;
  removeRecentWorkspace: (workspaceId: string) => void;
  openTaskDetails: (taskId: string) => void;
  closeTaskDetails: () => void;
  setTaskSearchQuery: (value: string) => void;
  setTaskFocusFilter: (filter: WorkspaceTaskFocusFilter | null) => void;
  clearTaskFocus: () => void;
  setTrackerActiveTaskId: (taskId: string | null) => void;
};

export const useWorkspaceUIStore = create<WorkspaceUIStore>()(
  persist(
    (set) => ({
      focusedWidgetId: null,
      viewportTargetWidgetId: null,
      workspaceZoom: 1,
      lastActiveWorkspaceId: null,
      recentWorkspaceIds: [],
      openedTaskId: null,
      taskSearchQuery: '',
      taskFocusFilter: null,
      trackerActiveTaskId: null,
      setFocusedWidgetId: (id) => set({ focusedWidgetId: id }),
      setViewportTargetWidgetId: (id) => set({ viewportTargetWidgetId: id }),
      setWorkspaceZoom: (zoom) => set({ workspaceZoom: clampWorkspaceZoom(zoom) }),
      setLastActiveWorkspaceId: (id) => set({ lastActiveWorkspaceId: id }),
      registerOpenedWorkspace: (workspaceId) => set((state) => ({
        lastActiveWorkspaceId: workspaceId,
        recentWorkspaceIds: [workspaceId, ...state.recentWorkspaceIds.filter((id) => id !== workspaceId)].slice(0, 12),
      })),
      removeRecentWorkspace: (workspaceId) => set((state) => ({
        lastActiveWorkspaceId: state.lastActiveWorkspaceId === workspaceId ? null : state.lastActiveWorkspaceId,
        recentWorkspaceIds: state.recentWorkspaceIds.filter((id) => id !== workspaceId),
      })),
      openTaskDetails: (taskId) => set({ openedTaskId: taskId }),
      closeTaskDetails: () => set({ openedTaskId: null }),
      setTaskSearchQuery: (value) => set({ taskSearchQuery: value }),
      setTaskFocusFilter: (filter) => set({ taskFocusFilter: filter }),
      clearTaskFocus: () => set({ taskSearchQuery: '', taskFocusFilter: null }),
      setTrackerActiveTaskId: (taskId) => set({
        trackerActiveTaskId: taskId,
      }),
    }),
    {
      name: 'taskflow-workspace-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        workspaceZoom: state.workspaceZoom,
        lastActiveWorkspaceId: state.lastActiveWorkspaceId,
        recentWorkspaceIds: state.recentWorkspaceIds,
      }),
    },
  ),
);
