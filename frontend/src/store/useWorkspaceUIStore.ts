import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { clampWorkspaceZoom, DEFAULT_WORKSPACE_ZOOM } from '../features/workspace/workspaceZoom';
import type { KanbanTaskTag } from '../types/widget';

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
  }
  | {
    type: 'initiative';
    value: string;
    label: string;
  };

export type EpicModalState =
  | {
    mode: 'create';
    initiativeId: null;
    sourceTaskId: string | null;
    forTaskDraft: boolean;
  }
  | {
    mode: 'edit';
    initiativeId: string;
    sourceTaskId: string | null;
    forTaskDraft: boolean;
  };

export type PendingTaskInitiativeSelection = {
  initiativeId: string;
  taskId: string | null;
  forTaskDraft: boolean;
};

export type TaskTypeModalState = {
  sourceTaskId: string | null;
  forTaskDraft: boolean;
};

export type PendingTaskTypeSelection = {
  taskTypeId: string;
  taskId: string | null;
  forTaskDraft: boolean;
};

export type TaskCreationDraft = {
  title?: string;
  description?: string;
  due_date?: string | null;
  tags?: KanbanTaskTag[];
  workflow_id?: string | null;
  current_state_id?: string | null;
  task_type_id?: string | null;
  initiative_id?: string | null;
  estimate_minutes?: number | null;
};

type FeedbackPillState = {
  id: number;
  message: string;
};

type PageViewport = {
  x: number;
  y: number;
  zoom: number;
};

type CalendarEventDeepLinkRequest = {
  id: number;
  targetKind: 'event';
  eventId: string;
  preferredWidgetId?: string | null;
} | null;

type WorkspaceUIStore = {
  focusedWidgetId: string | null;
  viewportTargetWidgetId: string | null;
  viewportOverviewRequestId: number;
  viewportZoomRequest: { id: number; zoom: number } | null;
  calendarEventDeepLinkRequest: CalendarEventDeepLinkRequest;
  pageViewportById: Record<string, PageViewport>;
  activePageIdByWorkspace: Record<string, string>;
  openedPageIdsByWorkspace: Record<string, string[]>;
  lastActiveWorkspaceId: string | null;
  recentWorkspaceIds: string[];
  feedbackPill: FeedbackPillState | null;
  openedTaskId: string | null;
  epicModalState: EpicModalState | null;
  returnEpicModalState: EpicModalState | null;
  taskTypeModalState: TaskTypeModalState | null;
  pendingTaskInitiativeSelection: PendingTaskInitiativeSelection | null;
  pendingTaskTypeSelection: PendingTaskTypeSelection | null;
  taskCreationDraft: TaskCreationDraft | null;
  taskSearchQuery: string;
  taskFocusFilter: WorkspaceTaskFocusFilter | null;
  trackerActiveTaskId: string | null;
  setFocusedWidgetId: (id: string | null) => void;
  setViewportTargetWidgetId: (id: string | null) => void;
  requestWorkspaceOverview: () => void;
  requestWorkspaceZoom: (zoom: number) => void;
  requestCalendarEventDeepLink: (payload: { eventId: string; preferredWidgetId?: string | null }) => void;
  setActivePage: (workspaceId: string, pageId: string) => void;
  registerOpenedPage: (workspaceId: string, pageId: string) => void;
  closeOpenedPage: (workspaceId: string, pageId: string) => void;
  removePageState: (workspaceId: string, pageId: string, nextActivePageId?: string | null) => void;
  setPageViewport: (pageId: string, viewport: PageViewport) => void;
  clearPageViewport: (pageId: string) => void;
  setPageZoom: (pageId: string, zoom: number) => void;
  removeWorkspacePages: (workspaceId: string) => void;
  setLastActiveWorkspaceId: (id: string | null) => void;
  registerOpenedWorkspace: (workspaceId: string) => void;
  removeRecentWorkspace: (workspaceId: string) => void;
  showFeedbackPill: (message: string) => void;
  clearFeedbackPill: () => void;
  openTaskDetails: (taskId: string) => void;
  openTaskDetailsFromEpic: (taskId: string) => void;
  openTaskCreationDraft: (draft: TaskCreationDraft) => void;
  openEpicCreateModal: (options?: { sourceTaskId?: string | null; forTaskDraft?: boolean }) => void;
  openEpicEditModal: (initiativeId: string, options?: { sourceTaskId?: string | null; forTaskDraft?: boolean }) => void;
  openEpicCreateFromTask: (options?: { sourceTaskId?: string | null; forTaskDraft?: boolean }) => void;
  openEpicEditFromTask: (initiativeId: string, options?: { sourceTaskId?: string | null; forTaskDraft?: boolean }) => void;
  closeEpicModal: () => void;
  openTaskTypeModal: (options?: { sourceTaskId?: string | null; forTaskDraft?: boolean }) => void;
  closeTaskTypeModal: () => void;
  setPendingTaskInitiativeSelection: (selection: PendingTaskInitiativeSelection | null) => void;
  setPendingTaskTypeSelection: (selection: PendingTaskTypeSelection | null) => void;
  closeTaskDetails: () => void;
  dismissTaskDetails: () => void;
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
      viewportOverviewRequestId: 0,
      viewportZoomRequest: null,
      calendarEventDeepLinkRequest: null,
      pageViewportById: {},
      activePageIdByWorkspace: {},
      openedPageIdsByWorkspace: {},
      lastActiveWorkspaceId: null,
      recentWorkspaceIds: [],
      feedbackPill: null,
      openedTaskId: null,
      epicModalState: null,
      returnEpicModalState: null,
      taskTypeModalState: null,
      pendingTaskInitiativeSelection: null,
      pendingTaskTypeSelection: null,
      taskCreationDraft: null,
      taskSearchQuery: '',
      taskFocusFilter: null,
      trackerActiveTaskId: null,
      setFocusedWidgetId: (id) => set({ focusedWidgetId: id }),
      setViewportTargetWidgetId: (id) => set({ viewportTargetWidgetId: id }),
      requestWorkspaceOverview: () => set((state) => ({ viewportOverviewRequestId: state.viewportOverviewRequestId + 1 })),
      requestWorkspaceZoom: (zoom) => set({ viewportZoomRequest: { id: Date.now() + Math.random(), zoom: clampWorkspaceZoom(zoom) } }),
      requestCalendarEventDeepLink: ({ eventId, preferredWidgetId }) => set({
        calendarEventDeepLinkRequest: {
          id: Date.now() + Math.random(),
          targetKind: 'event',
          eventId,
          preferredWidgetId: preferredWidgetId ?? null,
        },
      }),
      setActivePage: (workspaceId, pageId) => set((state) => {
        if (state.activePageIdByWorkspace[workspaceId] === pageId) {
          return state;
        }

        return {
          activePageIdByWorkspace: {
            ...state.activePageIdByWorkspace,
            [workspaceId]: pageId,
          },
        };
      }),
      registerOpenedPage: (workspaceId, pageId) => set((state) => {
        const currentOpenedPages = state.openedPageIdsByWorkspace[workspaceId] ?? [];
        const nextOpenedPages = [
          pageId,
          ...currentOpenedPages.filter((id) => id !== pageId),
        ].slice(0, 12);

        if (
          currentOpenedPages.length === nextOpenedPages.length
          && currentOpenedPages.every((id, index) => id === nextOpenedPages[index])
        ) {
          return state;
        }

        return {
          openedPageIdsByWorkspace: {
            ...state.openedPageIdsByWorkspace,
            [workspaceId]: nextOpenedPages,
          },
        };
      }),
      closeOpenedPage: (workspaceId, pageId) => set((state) => ({
        openedPageIdsByWorkspace: {
          ...state.openedPageIdsByWorkspace,
          [workspaceId]: (state.openedPageIdsByWorkspace[workspaceId] ?? []).filter((id) => id !== pageId),
        },
      })),
      removePageState: (workspaceId, pageId, nextActivePageId = null) => set((state) => {
        const nextOpenedPageIds = (state.openedPageIdsByWorkspace[workspaceId] ?? []).filter((id) => id !== pageId);
        const nextOpenedPageIdsByWorkspace = {
          ...state.openedPageIdsByWorkspace,
          [workspaceId]: nextOpenedPageIds,
        };

        const nextActivePageIdByWorkspace = { ...state.activePageIdByWorkspace };
        if (nextActivePageId) {
          nextActivePageIdByWorkspace[workspaceId] = nextActivePageId;
        } else {
          delete nextActivePageIdByWorkspace[workspaceId];
        }

        const nextPageViewportById = { ...state.pageViewportById };
        delete nextPageViewportById[pageId];

        return {
          openedPageIdsByWorkspace: nextOpenedPageIdsByWorkspace,
          activePageIdByWorkspace: nextActivePageIdByWorkspace,
          pageViewportById: nextPageViewportById,
        };
      }),
      setPageViewport: (pageId, viewport) => set((state) => ({
        pageViewportById: {
          ...state.pageViewportById,
          [pageId]: viewport,
        },
      })),
      clearPageViewport: (pageId) => set((state) => {
        if (!(pageId in state.pageViewportById)) {
          return state;
        }

        const remainingViewports = { ...state.pageViewportById };
        delete remainingViewports[pageId];
        return {
          pageViewportById: remainingViewports,
        };
      }),
      setPageZoom: (pageId, zoom) => set((state) => {
        const nextZoom = clampWorkspaceZoom(zoom);
        const previousViewport = state.pageViewportById[pageId];

        if (previousViewport && Math.abs(previousViewport.zoom - nextZoom) < 0.0001) {
          return state;
        }

        return {
          pageViewportById: {
            ...state.pageViewportById,
            [pageId]: {
              x: previousViewport?.x ?? 0,
              y: previousViewport?.y ?? 0,
              zoom: nextZoom,
            },
          },
        };
      }),
      removeWorkspacePages: (workspaceId) => set((state) => {
        const nextActivePageIdByWorkspace = { ...state.activePageIdByWorkspace };
        delete nextActivePageIdByWorkspace[workspaceId];

        const nextOpenedPageIdsByWorkspace = { ...state.openedPageIdsByWorkspace };
        delete nextOpenedPageIdsByWorkspace[workspaceId];

        return {
          activePageIdByWorkspace: nextActivePageIdByWorkspace,
          openedPageIdsByWorkspace: nextOpenedPageIdsByWorkspace,
        };
      }),
      setLastActiveWorkspaceId: (id) => set({ lastActiveWorkspaceId: id }),
      registerOpenedWorkspace: (workspaceId) => set((state) => ({
        lastActiveWorkspaceId: workspaceId,
        recentWorkspaceIds: [workspaceId, ...state.recentWorkspaceIds.filter((id) => id !== workspaceId)].slice(0, 12),
      })),
      removeRecentWorkspace: (workspaceId) => set((state) => ({
        lastActiveWorkspaceId: state.lastActiveWorkspaceId === workspaceId ? null : state.lastActiveWorkspaceId,
        recentWorkspaceIds: state.recentWorkspaceIds.filter((id) => id !== workspaceId),
      })),
      showFeedbackPill: (message) => set({
        feedbackPill: {
          id: Date.now() + Math.random(),
          message,
        },
      }),
      clearFeedbackPill: () => set({ feedbackPill: null }),
      openTaskDetails: (taskId) => set({ openedTaskId: taskId, taskCreationDraft: null }),
      openTaskDetailsFromEpic: (taskId) => set((state) => ({
        openedTaskId: taskId,
        taskCreationDraft: null,
        returnEpicModalState: state.epicModalState,
        epicModalState: null,
      })),
      openTaskCreationDraft: (draft) => set({ openedTaskId: null, taskCreationDraft: draft }),
      openEpicCreateModal: (options) => set({
        epicModalState: {
          mode: 'create',
          initiativeId: null,
          sourceTaskId: options?.sourceTaskId ?? null,
          forTaskDraft: options?.forTaskDraft ?? false,
        },
      }),
      openEpicEditModal: (initiativeId, options) => set({
        epicModalState: {
          mode: 'edit',
          initiativeId,
          sourceTaskId: options?.sourceTaskId ?? null,
          forTaskDraft: options?.forTaskDraft ?? false,
        },
      }),
      openEpicCreateFromTask: (options) => set({
        epicModalState: {
          mode: 'create',
          initiativeId: null,
          sourceTaskId: options?.sourceTaskId ?? null,
          forTaskDraft: options?.forTaskDraft ?? false,
        },
      }),
      openEpicEditFromTask: (initiativeId, options) => set({
        epicModalState: {
          mode: 'edit',
          initiativeId,
          sourceTaskId: options?.sourceTaskId ?? null,
          forTaskDraft: options?.forTaskDraft ?? false,
        },
      }),
      closeEpicModal: () => set({ epicModalState: null }),
      openTaskTypeModal: (options) => set({
        taskTypeModalState: {
          sourceTaskId: options?.sourceTaskId ?? null,
          forTaskDraft: options?.forTaskDraft ?? false,
        },
      }),
      closeTaskTypeModal: () => set({ taskTypeModalState: null }),
      setPendingTaskInitiativeSelection: (selection) => set({ pendingTaskInitiativeSelection: selection }),
      setPendingTaskTypeSelection: (selection) => set({ pendingTaskTypeSelection: selection }),
      closeTaskDetails: () => set((state) => ({
        openedTaskId: null,
        taskCreationDraft: null,
        pendingTaskInitiativeSelection: null,
        epicModalState: state.returnEpicModalState ?? state.epicModalState,
        returnEpicModalState: null,
      })),
      dismissTaskDetails: () => set({
        openedTaskId: null,
        taskCreationDraft: null,
        pendingTaskInitiativeSelection: null,
        returnEpicModalState: null,
      }),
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
        pageViewportById: state.pageViewportById,
        activePageIdByWorkspace: state.activePageIdByWorkspace,
        openedPageIdsByWorkspace: state.openedPageIdsByWorkspace,
        lastActiveWorkspaceId: state.lastActiveWorkspaceId,
        recentWorkspaceIds: state.recentWorkspaceIds,
      }),
      merge: (persistedState, currentState) => {
        const typedPersistedState = persistedState as Partial<WorkspaceUIStore> & {
          workspaceZoom?: number;
          pageViewportById?: Record<string, Partial<PageViewport>>;
        };
        const legacyZoom = clampWorkspaceZoom(typedPersistedState.workspaceZoom ?? DEFAULT_WORKSPACE_ZOOM);
        const persistedViewports = typedPersistedState.pageViewportById ?? {};

        return {
          ...currentState,
          ...typedPersistedState,
          pageViewportById: Object.fromEntries(
            Object.entries(persistedViewports).map(([workspaceId, viewport]) => [
              workspaceId,
              {
                x: typeof viewport?.x === 'number' ? viewport.x : 0,
                y: typeof viewport?.y === 'number' ? viewport.y : 0,
                zoom: typeof viewport?.zoom === 'number' ? clampWorkspaceZoom(viewport.zoom) : legacyZoom,
              },
            ]),
          ),
        };
      },
    },
  ),
);
