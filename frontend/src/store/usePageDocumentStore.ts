import { create } from 'zustand';
import { deepClone } from '../lib/deepClone';
import {
  createDefaultDocumentPresentation,
  createEmptyDocumentContent,
  normalizeDocumentContent,
  normalizeDocumentPresentation,
  type DocumentContent,
  type DocumentPresentation,
} from '../lib/document';
import type { WorkspacePage } from '../types/page';
import { updatePageInWorkspaces } from './workspaceDomainHelpers';
import { useWorkspaceStore } from './useWorkspaceStore';
import { updatePageDocumentWithPersistence } from './workspacePageDocumentPersistence';

export type PageDocumentDraft = {
  content: DocumentContent;
  presentation: DocumentPresentation;
  lastPersistedContent: DocumentContent;
  lastPersistedPresentation: DocumentPresentation;
  dirty: boolean;
  saving: boolean;
  error?: string;
};

type PageDocumentStore = {
  draftsByPageId: Record<string, PageDocumentDraft>;
  ensureHydrated: (page: WorkspacePage) => void;
  updateDraftContent: (pageId: string, content: DocumentContent) => void;
  updateDraftPresentation: (pageId: string, presentation: DocumentPresentation) => void;
  updateDraft: (pageId: string, updater: (draft: PageDocumentDraft) => PageDocumentDraft) => void;
  removeDraft: (pageId: string) => void;
  removeWorkspaceDrafts: (pageIds: string[]) => void;
};

const buildDraftFromPage = (page: WorkspacePage): PageDocumentDraft => {
  const content = normalizeDocumentContent(page.document_state?.content ?? createEmptyDocumentContent());
  const presentation = normalizeDocumentPresentation(page.document_state?.presentation ?? createDefaultDocumentPresentation());

  return {
    content,
    presentation,
    lastPersistedContent: deepClone(content),
    lastPersistedPresentation: deepClone(presentation),
    dirty: false,
    saving: false,
    error: undefined,
  };
};

const updateWorkspacePageDocumentState = (
  pageId: string,
  content: DocumentContent,
  presentation: DocumentPresentation,
) => {
  useWorkspaceStore.setState((state) => ({
    workspaces: updatePageInWorkspaces(state.workspaces, pageId, (page) => ({
      ...page,
      document_state: {
        page_id: page.id,
        content: deepClone(content),
        presentation: deepClone(presentation),
      },
    })),
  }));
};

export const usePageDocumentStore = create<PageDocumentStore>()((set, get) => ({
  draftsByPageId: {},

  ensureHydrated: (page) => {
    if (page.kind !== 'document') {
      return;
    }

    set((state) => {
      const existingDraft = state.draftsByPageId[page.id];
      if (existingDraft?.dirty) {
        return state;
      }

      const nextDraft = buildDraftFromPage(page);
      if (existingDraft && JSON.stringify(existingDraft.lastPersistedContent) === JSON.stringify(nextDraft.lastPersistedContent)
        && JSON.stringify(existingDraft.lastPersistedPresentation) === JSON.stringify(nextDraft.lastPersistedPresentation)
      ) {
        return state;
      }

      return {
        draftsByPageId: {
          ...state.draftsByPageId,
          [page.id]: nextDraft,
        },
      };
    });
  },

  updateDraft: (pageId, updater) => {
    set((state) => {
      const currentDraft = state.draftsByPageId[pageId];
      if (!currentDraft) {
        return state;
      }

      const nextDraft = updater(currentDraft);
      if (nextDraft === currentDraft) {
        return state;
      }

      return {
        draftsByPageId: {
          ...state.draftsByPageId,
          [pageId]: nextDraft,
        },
      };
    });
  },

  updateDraftContent: (pageId, content) => {
    const currentDraft = get().draftsByPageId[pageId];
    if (!currentDraft) {
      return;
    }

    const nextContent = normalizeDocumentContent(content);
    const nextPresentation = currentDraft.presentation;

    set((state) => ({
      draftsByPageId: {
        ...state.draftsByPageId,
        [pageId]: {
          ...state.draftsByPageId[pageId],
          content: nextContent,
          dirty: true,
          error: undefined,
        },
      },
    }));

    updateWorkspacePageDocumentState(pageId, nextContent, nextPresentation);
    updatePageDocumentWithPersistence(pageId, { content: nextContent, presentation: nextPresentation }, get().updateDraft);
  },

  updateDraftPresentation: (pageId, presentation) => {
    const currentDraft = get().draftsByPageId[pageId];
    if (!currentDraft) {
      return;
    }

    const nextPresentation = normalizeDocumentPresentation(presentation);
    const nextContent = currentDraft.content;

    set((state) => ({
      draftsByPageId: {
        ...state.draftsByPageId,
        [pageId]: {
          ...state.draftsByPageId[pageId],
          presentation: nextPresentation,
          dirty: true,
          error: undefined,
        },
      },
    }));

    updateWorkspacePageDocumentState(pageId, nextContent, nextPresentation);
    updatePageDocumentWithPersistence(pageId, { content: nextContent, presentation: nextPresentation }, get().updateDraft);
  },

  removeDraft: (pageId) => set((state) => {
    if (!(pageId in state.draftsByPageId)) {
      return state;
    }

    const nextDrafts = { ...state.draftsByPageId };
    delete nextDrafts[pageId];
    return { draftsByPageId: nextDrafts };
  }),

  removeWorkspaceDrafts: (pageIds) => set((state) => {
    if (pageIds.length === 0) {
      return state;
    }

    const nextDrafts = { ...state.draftsByPageId };
    let changed = false;
    for (const pageId of pageIds) {
      if (pageId in nextDrafts) {
        delete nextDrafts[pageId];
        changed = true;
      }
    }

    return changed ? { draftsByPageId: nextDrafts } : state;
  }),
}));
