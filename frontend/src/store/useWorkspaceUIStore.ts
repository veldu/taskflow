import { create } from 'zustand';

type WorkspaceUIStore = {
  focusedWidgetId: string | null;
  workspaceZoom: number;
  openedTaskId: string | null;
  trackerActiveTaskId: string | null;
  trackerRunning: boolean;
  trackerStartedAt: string | null;
  trackerAccumulatedMs: number;
  setFocusedWidgetId: (id: string | null) => void;
  setWorkspaceZoom: (zoom: number) => void;
  openTaskDetails: (taskId: string) => void;
  closeTaskDetails: () => void;
  setTrackerActiveTaskId: (taskId: string | null) => void;
  startTracker: () => void;
  pauseTracker: () => void;
  stopTracker: () => void;
  clearTrackerAccumulated: () => void;
};

export const useWorkspaceUIStore = create<WorkspaceUIStore>()((set) => ({
  focusedWidgetId: null,
  workspaceZoom: 1,
  openedTaskId: null,
  trackerActiveTaskId: null,
  trackerRunning: false,
  trackerStartedAt: null,
  trackerAccumulatedMs: 0,
  setFocusedWidgetId: (id) => set({ focusedWidgetId: id }),
  setWorkspaceZoom: (zoom) => set({ workspaceZoom: zoom }),
  openTaskDetails: (taskId) => set({ openedTaskId: taskId }),
  closeTaskDetails: () => set({ openedTaskId: null }),
  setTrackerActiveTaskId: (taskId) => set({
    trackerActiveTaskId: taskId,
    trackerRunning: false,
    trackerStartedAt: null,
    trackerAccumulatedMs: 0,
  }),
  startTracker: () => set((state) => {
    if (!state.trackerActiveTaskId || state.trackerRunning) {
      return state;
    }

    return {
      trackerRunning: true,
      trackerStartedAt: new Date().toISOString(),
    };
  }),
  pauseTracker: () => set((state) => {
    if (!state.trackerRunning || !state.trackerStartedAt) {
      return state;
    }

    const elapsedMs = Math.max(0, Date.now() - new Date(state.trackerStartedAt).getTime());
    return {
      trackerRunning: false,
      trackerStartedAt: null,
      trackerAccumulatedMs: state.trackerAccumulatedMs + elapsedMs,
    };
  }),
  stopTracker: () => set((state) => {
    const elapsedMs = state.trackerRunning && state.trackerStartedAt
      ? Math.max(0, Date.now() - new Date(state.trackerStartedAt).getTime())
      : 0;

    return {
      trackerRunning: false,
      trackerStartedAt: null,
      trackerAccumulatedMs: state.trackerAccumulatedMs + elapsedMs,
    };
  }),
  clearTrackerAccumulated: () => set({
    trackerRunning: false,
    trackerStartedAt: null,
    trackerAccumulatedMs: 0,
  }),
}));
