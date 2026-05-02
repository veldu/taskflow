import { apiRequest } from '../lib/apiClient';
import { deepClone } from '../lib/deepClone';
import type { DocumentContent, DocumentPresentation } from '../lib/document';

type PageDocumentSnapshot = {
  content: DocumentContent;
  presentation: DocumentPresentation;
};

type UpdateDocumentDraftInStore = (
  pageId: string,
  updater: (draft: PageDocumentSnapshot & {
    lastPersistedContent: DocumentContent;
    lastPersistedPresentation: DocumentPresentation;
    dirty: boolean;
    saving: boolean;
    error?: string;
  }) => PageDocumentSnapshot & {
    lastPersistedContent: DocumentContent;
    lastPersistedPresentation: DocumentPresentation;
    dirty: boolean;
    saving: boolean;
    error?: string;
  },
) => void;

type PendingPageDocumentSave = {
  timeout: ReturnType<typeof setTimeout>;
  snapshot: PageDocumentSnapshot;
  updateDraftInStore: UpdateDocumentDraftInStore;
};

const DOCUMENT_SAVE_DEBOUNCE_MS = 300;
const pendingPageDocumentSaves = new Map<string, PendingPageDocumentSave>();

const snapshotsMatch = (left: PageDocumentSnapshot, right: PageDocumentSnapshot) => (
  JSON.stringify(left) === JSON.stringify(right)
);

const savePageDocumentState = async (
  pageId: string,
  pendingSave: PendingPageDocumentSave,
) => {
  const snapshot = deepClone(pendingSave.snapshot);

  pendingSave.updateDraftInStore(pageId, (draft) => ({
    ...draft,
    saving: true,
    error: undefined,
  }));

  try {
    await apiRequest(`/pages/${pageId}`, {
      method: 'PATCH',
      body: {
        document_content: snapshot.content,
        document_presentation: snapshot.presentation,
      },
    });

    pendingSave.updateDraftInStore(pageId, (draft) => {
      const currentSnapshot = {
        content: draft.content,
        presentation: draft.presentation,
      };
      const isStillCurrent = snapshotsMatch(currentSnapshot, snapshot);

      return {
        ...draft,
        lastPersistedContent: isStillCurrent ? deepClone(snapshot.content) : draft.lastPersistedContent,
        lastPersistedPresentation: isStillCurrent ? deepClone(snapshot.presentation) : draft.lastPersistedPresentation,
        dirty: isStillCurrent ? false : draft.dirty,
        saving: false,
        error: undefined,
      };
    });

    return true;
  } catch (error) {
    pendingSave.updateDraftInStore(pageId, (draft) => ({
      ...draft,
      dirty: true,
      saving: false,
      error: 'No se pudieron guardar los cambios del documento. Reintentaremos al seguir editando.',
    }));
    console.error('Error al guardar documento', error);
    return false;
  }
};

export const flushPendingPageDocumentSaves = async () => {
  const saves = Array.from(pendingPageDocumentSaves.entries());
  pendingPageDocumentSaves.clear();

  for (const [pageId, pendingSave] of saves) {
    clearTimeout(pendingSave.timeout);
    await savePageDocumentState(pageId, pendingSave);
  }
};

export const updatePageDocumentWithPersistence = (
  pageId: string,
  snapshot: PageDocumentSnapshot,
  updateDraftInStore: UpdateDocumentDraftInStore,
) => {
  const existing = pendingPageDocumentSaves.get(pageId);
  if (existing) {
    clearTimeout(existing.timeout);
  }

  const timeout = setTimeout(async () => {
    const pendingSave = pendingPageDocumentSaves.get(pageId);
    if (!pendingSave) {
      return;
    }

    await savePageDocumentState(pageId, pendingSave);
    if (pendingPageDocumentSaves.get(pageId) === pendingSave) {
      pendingPageDocumentSaves.delete(pageId);
    }
  }, DOCUMENT_SAVE_DEBOUNCE_MS);

  pendingPageDocumentSaves.set(pageId, {
    timeout,
    snapshot: deepClone(snapshot),
    updateDraftInStore,
  });
};
