import { create } from 'zustand';
import { apiRequest } from '../lib/apiClient';
import type { Workspace } from '../types/workspace';
import type { PageKind, WorkspacePage } from '../types/page';
import {
  canMoveWorkspacePageToParent,
  createWorkspacePatch,
  getInitialWorkspacePage,
  getWorkspacePageDescendantIds,
  getOrderedWorkspacePages,
  moveWorkspacePage,
  reorderWorkspacePagesWithinSameParent,
} from './workspaceStoreUtils';
import { useTaskStore } from './useTaskStore';
import { useTaskTypeStore } from './useTaskTypeStore';
import { useWorkflowStore } from './useWorkflowStore';
import { useInitiativeStore } from './useInitiativeStore';
import { flushPendingWidgetSaves } from './workspaceWidgetPersistence';
import { flushPendingPageDocumentSaves } from './workspacePageDocumentPersistence';
import { useWorkspaceUIStore } from './useWorkspaceUIStore';
import { useCalendarStore } from './useCalendarStore';
import { usePageDocumentStore } from './usePageDocumentStore';

export type WorkspaceStore = {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  isLoading: boolean;
  error?: string;
  clearError: () => void;
  loadWorkspaces: (preferredWorkspaceId?: string | null) => Promise<void>;
  setActiveWorkspace: (id: string | null) => void;
  hydrateWorkspace: (workspace: Workspace) => Promise<void>;
  createWorkspace: (name?: string) => Promise<Workspace | null>;
  createPage: (workspaceId: string, payload: { kind: PageKind; title: string; parentPageId?: string | null }) => Promise<WorkspacePage | null>;
  renamePage: (workspaceId: string, pageId: string, title: string) => Promise<void>;
  movePage: (workspaceId: string, pageId: string, targetParentPageId: string | null, targetIndex: number) => Promise<void>;
  reorderPagesWithinSameParent: (workspaceId: string, pageId: string, targetIndex: number) => Promise<void>;
  deletePage: (workspaceId: string, pageId: string) => Promise<void>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  togglePin: (workspaceId: string) => Promise<void>;
  renameWorkspace: (workspaceId: string, name: string) => Promise<void>;
};

const preloadWorkspaceResources = async (workspaceId: string) => {
  await Promise.all([
    useTaskStore.getState().loadWorkspaceTasks(workspaceId),
    useTaskTypeStore.getState().loadWorkspaceTaskTypes(workspaceId),
    useWorkflowStore.getState().loadWorkspaceWorkflows(workspaceId),
    useInitiativeStore.getState().loadWorkspaceInitiatives(workspaceId),
    useCalendarStore.getState().ensureTrackerBootstrap(workspaceId),
  ]);
};

export const useWorkspaceStore = create<WorkspaceStore>()((set, get) => {
  return {
    workspaces: [],
    activeWorkspaceId: null,
    isLoading: true,
    error: undefined,
    clearError: () => set({ error: undefined }),

    loadWorkspaces: async (preferredWorkspaceId = null) => {
      set({ isLoading: true, error: undefined });
      await flushPendingWidgetSaves();
      await flushPendingPageDocumentSaves();
      try {
        const workspaces = await apiRequest<Workspace[]>('/workspaces/');
        const previousActiveWorkspaceId = get().activeWorkspaceId;
        const lastActiveWorkspaceId = useWorkspaceUIStore.getState().lastActiveWorkspaceId;
        const preferredActiveWorkspaceId = preferredWorkspaceId ?? previousActiveWorkspaceId ?? lastActiveWorkspaceId;
        const activeWorkspaceId = workspaces.some((ws) => ws.id === preferredActiveWorkspaceId)
          ? (preferredActiveWorkspaceId ?? null)
          : (workspaces[0]?.id ?? null);

        if (activeWorkspaceId) {
          await preloadWorkspaceResources(activeWorkspaceId);
        }

        const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null;
        const initialPage = getInitialWorkspacePage(activeWorkspace);

        set({
          workspaces,
          activeWorkspaceId,
          isLoading: false,
        });
        if (activeWorkspaceId) {
          useWorkspaceUIStore.getState().registerOpenedWorkspace(activeWorkspaceId);
          if (initialPage) {
            const rememberedPageId = useWorkspaceUIStore.getState().activePageIdByWorkspace[activeWorkspaceId];
            const nextPageId = activeWorkspace?.pages.some((page) => page.id === rememberedPageId && !page.archived_at)
              ? rememberedPageId!
              : initialPage.id;
            useWorkspaceUIStore.getState().setActivePage(activeWorkspaceId, nextPageId);
          }
        } else {
          useWorkspaceUIStore.getState().setLastActiveWorkspaceId(null);
        }
      } catch (error) {
        console.error(error);
        const message = error instanceof Error ? error.message : 'Error desconocido';
        set({ isLoading: false, error: message });
      }
    },

    setActiveWorkspace: (id: string | null) => {
      const currentActiveWorkspaceId = get().activeWorkspaceId;
      if (currentActiveWorkspaceId === id) {
        return;
      }

      if (!id) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(null);
        useWorkspaceUIStore.getState().closeTaskDetails();
        useWorkspaceUIStore.getState().closeEpicModal();
        useWorkspaceUIStore.getState().setLastActiveWorkspaceId(null);
        set({ activeWorkspaceId: null });
        return;
      }

      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      useWorkspaceUIStore.getState().closeTaskDetails();
      useWorkspaceUIStore.getState().closeEpicModal();
      useWorkspaceUIStore.getState().registerOpenedWorkspace(id);
      const targetWorkspace = get().workspaces.find((workspace) => workspace.id === id) ?? null;
      const initialPage = getInitialWorkspacePage(targetWorkspace);
      if (initialPage) {
        const rememberedPageId = useWorkspaceUIStore.getState().activePageIdByWorkspace[id];
        const nextPageId = targetWorkspace?.pages.some((page) => page.id === rememberedPageId && !page.archived_at)
          ? rememberedPageId!
          : initialPage.id;
        useWorkspaceUIStore.getState().setActivePage(id, nextPageId);
      }
      set({ activeWorkspaceId: id });

      void (async () => {
        await flushPendingWidgetSaves();
        await flushPendingPageDocumentSaves();
        await preloadWorkspaceResources(id);
      })();
    },

    hydrateWorkspace: async (workspace) => {
      useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      useWorkspaceUIStore.getState().closeTaskDetails();
      useWorkspaceUIStore.getState().closeEpicModal();
      await preloadWorkspaceResources(workspace.id);
      const initialPage = getInitialWorkspacePage(workspace);

      set((state) => {
        const existingWorkspace = state.workspaces.find((item) => item.id === workspace.id);
        const nextWorkspaces = existingWorkspace
          ? state.workspaces.map((item) => (item.id === workspace.id ? workspace : item))
          : [...state.workspaces, workspace];

        return {
          workspaces: nextWorkspaces,
          activeWorkspaceId: workspace.id,
          isLoading: false,
          error: undefined,
        };
      });

      useWorkspaceUIStore.getState().registerOpenedWorkspace(workspace.id);
      if (initialPage) {
        useWorkspaceUIStore.getState().setActivePage(workspace.id, initialPage.id);
      }
    },

    createWorkspace: async (name = 'Espacio de Trabajo') => {
      try {
        const workspace = await apiRequest<Workspace>('/workspaces/', {
          method: 'POST',
          body: { name },
        });
        set((state) => ({
          workspaces: [...state.workspaces, workspace],
          activeWorkspaceId: workspace.id,
        }));
        useWorkspaceUIStore.getState().registerOpenedWorkspace(workspace.id);
        const initialPage = getInitialWorkspacePage(workspace);
        if (initialPage) {
          useWorkspaceUIStore.getState().setActivePage(workspace.id, initialPage.id);
        }
        return workspace;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    deleteWorkspace: async (workspaceId: string) => {
      const previousWorkspaces = get().workspaces;
      const previousActiveWorkspaceId = get().activeWorkspaceId;
      const previousFocusedWidgetId = useWorkspaceUIStore.getState().focusedWidgetId;
      const targetWorkspace = previousWorkspaces.find((workspace) => workspace.id === workspaceId) ?? null;

      set({ error: undefined });
      useTaskStore.getState().removeWorkspaceTaskCache(workspaceId);
      useTaskTypeStore.getState().removeWorkspaceTaskTypeCache(workspaceId);
      useWorkflowStore.getState().removeWorkspaceWorkflowCache(workspaceId);
      useInitiativeStore.getState().removeWorkspaceInitiativeCache(workspaceId);
      useCalendarStore.getState().invalidateWorkspaceCalendar(workspaceId);
      useWorkspaceUIStore.getState().removeWorkspacePages(workspaceId);
      usePageDocumentStore.getState().removeWorkspaceDrafts(targetWorkspace?.pages.map((page) => page.id) ?? []);
      const remainingWorkspaces = previousWorkspaces.filter((ws) => ws.id !== workspaceId);
      const nextActiveWorkspaceId =
        previousActiveWorkspaceId === workspaceId
          ? remainingWorkspaces[0]?.id ?? null
          : previousActiveWorkspaceId;

      set({
        workspaces: remainingWorkspaces,
        activeWorkspaceId: nextActiveWorkspaceId,
      });
      useWorkspaceUIStore.getState().removeRecentWorkspace(workspaceId);
      if (nextActiveWorkspaceId) {
        useWorkspaceUIStore.getState().registerOpenedWorkspace(nextActiveWorkspaceId);
      }
      if (previousActiveWorkspaceId === workspaceId || previousFocusedWidgetId) {
        useWorkspaceUIStore.getState().setFocusedWidgetId(null);
      }

      try {
        await apiRequest(`/workspaces/${workspaceId}`, { method: 'DELETE' });
      } catch (error) {
        console.error(error);
        set({
          workspaces: previousWorkspaces,
          activeWorkspaceId: previousActiveWorkspaceId,
          error: 'No se pudo eliminar el espacio. Se ha restaurado el estado anterior.',
        });
        useWorkspaceUIStore.getState().setFocusedWidgetId(previousFocusedWidgetId);
        if (previousActiveWorkspaceId) {
          useWorkspaceUIStore.getState().registerOpenedWorkspace(previousActiveWorkspaceId);
        }
      }
    },

    createPage: async (workspaceId, payload) => {
      try {
        const page = await apiRequest<WorkspacePage>('/pages/', {
          method: 'POST',
          body: {
            workspace_id: workspaceId,
            kind: payload.kind,
            title: payload.title,
            parent_page_id: payload.parentPageId ?? null,
          },
        });

        set((state) => ({
          workspaces: state.workspaces.map((workspace) => (
            workspace.id === workspaceId
              ? {
                ...workspace,
                pages: [...workspace.pages, page],
              }
              : workspace
          )),
        }));
        useWorkspaceUIStore.getState().setActivePage(workspaceId, page.id);
        return page;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    renamePage: async (workspaceId, pageId, title) => {
      const previousWorkspaces = get().workspaces;
      const trimmedTitle = title.trim();
      if (!trimmedTitle) {
        return;
      }

      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces.map((workspace) => (
          workspace.id === workspaceId
            ? {
              ...workspace,
              pages: workspace.pages.map((page) => (
                page.id === pageId
                  ? { ...page, title: trimmedTitle }
                  : page
              )),
            }
            : workspace
        )),
      }));

      try {
        await apiRequest(`/pages/${pageId}`, {
          method: 'PATCH',
          body: { title: trimmedTitle },
        });
      } catch (error) {
        console.error('Error renombrando página', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo renombrar la página. Se ha restaurado el estado anterior.',
        });
      }
    },

    movePage: async (workspaceId, pageId, targetParentPageId, targetIndex) => {
      const previousWorkspaces = get().workspaces;
      const targetWorkspace = previousWorkspaces.find((workspace) => workspace.id === workspaceId) ?? null;
      if (!targetWorkspace) {
        return;
      }

      if (!canMoveWorkspacePageToParent(targetWorkspace.pages, pageId, targetParentPageId)) {
        return;
      }

      const nextPages = moveWorkspacePage(targetWorkspace.pages, pageId, targetParentPageId, targetIndex);
      if (nextPages === targetWorkspace.pages) {
        return;
      }

      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces.map((workspace) => (
          workspace.id === workspaceId
            ? {
              ...workspace,
              pages: nextPages,
            }
            : workspace
        )),
      }));

      try {
        await apiRequest(`/pages/reorder/${workspaceId}`, {
          method: 'POST',
          body: {
            items: nextPages
              .filter((page) => !page.archived_at)
              .map((page) => ({
                id: page.id,
                position: page.position,
                parent_page_id: page.parent_page_id,
              })),
          },
        });
      } catch (error) {
        console.error('Error reordenando páginas', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo mover la página. Se ha restaurado el estado anterior.',
        });
      }
    },

    reorderPagesWithinSameParent: async (workspaceId, pageId, targetIndex) => {
      const previousWorkspaces = get().workspaces;
      const targetWorkspace = previousWorkspaces.find((workspace) => workspace.id === workspaceId) ?? null;
      if (!targetWorkspace) {
        return;
      }

      const nextPages = reorderWorkspacePagesWithinSameParent(targetWorkspace.pages, pageId, targetIndex);
      if (nextPages === targetWorkspace.pages) {
        return;
      }

      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces.map((workspace) => (
          workspace.id === workspaceId
            ? {
              ...workspace,
              pages: nextPages,
            }
            : workspace
        )),
      }));

      try {
        await apiRequest(`/pages/reorder/${workspaceId}`, {
          method: 'POST',
          body: {
            items: nextPages
              .filter((page) => !page.archived_at)
              .map((page) => ({
                id: page.id,
                position: page.position,
                parent_page_id: page.parent_page_id,
              })),
          },
        });
      } catch (error) {
        console.error('Error reordenando páginas del workspace', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo reordenar las páginas. Se ha restaurado el estado anterior.',
        });
      }
    },

    deletePage: async (workspaceId, pageId) => {
      const previousWorkspaces = get().workspaces;
      const targetWorkspace = previousWorkspaces.find((workspace) => workspace.id === workspaceId) ?? null;
      if (!targetWorkspace) {
        return;
      }
      const previousActivePageId = useWorkspaceUIStore.getState().activePageIdByWorkspace[workspaceId] ?? null;
      const archivedPageIds = [pageId, ...getWorkspacePageDescendantIds(targetWorkspace.pages, pageId)];

      const remainingPages = targetWorkspace.pages.filter((page) => !archivedPageIds.includes(page.id) && !page.archived_at);
      const orderedRemainingPages = getOrderedWorkspacePages({
        ...targetWorkspace,
        pages: remainingPages,
      });
      const nextActivePageId = orderedRemainingPages.find((page) => page.kind === 'document')?.id
        ?? orderedRemainingPages[0]?.id
        ?? null;

      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces.map((workspace) => (
          workspace.id === workspaceId
            ? {
              ...workspace,
              pages: workspace.pages.map((page) => (
                archivedPageIds.includes(page.id)
                  ? { ...page, archived_at: new Date().toISOString() }
                  : page
              )),
            }
            : workspace
        )),
      }));
      const currentActivePageId = useWorkspaceUIStore.getState().activePageIdByWorkspace[workspaceId] ?? null;
      if (currentActivePageId && archivedPageIds.includes(currentActivePageId)) {
        useWorkspaceUIStore.getState().removePageState(workspaceId, currentActivePageId, nextActivePageId);
      }
      for (const archivedPageId of archivedPageIds) {
        usePageDocumentStore.getState().removeDraft(archivedPageId);
        if (archivedPageId !== currentActivePageId) {
          useWorkspaceUIStore.getState().clearPageViewport(archivedPageId);
        }
      }

      try {
        await apiRequest(`/pages/${pageId}`, {
          method: 'PATCH',
          body: { archived: true },
        });
      } catch (error) {
        console.error('Error borrando página', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo borrar la página. Se ha restaurado el estado anterior.',
        });

        if (previousActivePageId) {
          useWorkspaceUIStore.getState().setActivePage(workspaceId, previousActivePageId);
        }
        if (!previousActivePageId && nextActivePageId) {
          useWorkspaceUIStore.getState().setActivePage(workspaceId, nextActivePageId);
        }
      }
    },

    togglePin: async (workspaceId: string) => {
      const workspace = get().workspaces.find((ws) => ws.id === workspaceId);
      if (!workspace) return;

      const previousWorkspaces = get().workspaces;
      const newPin = !workspace.is_pinned;
      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces
          .map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { is_pinned: newPin }) : ws))
          .sort((a, b) => (a.is_pinned === b.is_pinned ? 0 : a.is_pinned ? -1 : 1)),
      }));

      try {
        await apiRequest(`/workspaces/${workspaceId}`, {
          method: 'PATCH',
          body: { is_pinned: newPin },
        });
      } catch (error) {
        console.error('Error al pinear workspace', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo actualizar el pin del espacio. Se ha restaurado el estado anterior.',
        });
      }
    },

    renameWorkspace: async (workspaceId: string, name: string) => {
      const previousWorkspaces = get().workspaces;

      set({ error: undefined });
      set((state) => ({
        workspaces: state.workspaces.map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { name }) : ws)),
      }));

      try {
        await apiRequest(`/workspaces/${workspaceId}`, {
          method: 'PATCH',
          body: { name },
        });
      } catch (error) {
        console.error('Error renombrando workspace', error);
        set({
          workspaces: previousWorkspaces,
          error: 'No se pudo renombrar el espacio. Se ha restaurado el estado anterior.',
        });
      }
    },
  };
});
