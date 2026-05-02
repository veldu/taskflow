import React, { useEffect, useMemo } from 'react';
import { DocumentEditor } from '../../components/editor/DocumentEditor';
import { normalizeDocumentContent } from '../../lib/document';
import { usePageDocumentStore } from '../../store/usePageDocumentStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { WorkspacePage } from '../../types/page';

interface DocumentPageSurfaceProps {
  page: WorkspacePage;
}

export const DocumentPageSurface: React.FC<DocumentPageSurfaceProps> = ({ page }) => {
  const ensureHydrated = usePageDocumentStore((state) => state.ensureHydrated);
  const updateDraftContent = usePageDocumentStore((state) => state.updateDraftContent);
  const draft = usePageDocumentStore((state) => state.draftsByPageId[page.id]);
  const renamePage = useWorkspaceStore((state) => state.renamePage);

  useEffect(() => {
    ensureHydrated(page);
  }, [ensureHydrated, page]);

  const documentValue = useMemo(
    () => normalizeDocumentContent(draft?.content ?? page.document_state?.content ?? null),
    [draft?.content, page.document_state?.content],
  );

  const commitTitle = async (rawValue: string) => {
    const nextTitle = rawValue.trim();
    if (!nextTitle) {
      return;
    }

    if (nextTitle === page.title) {
      return;
    }

    await renamePage(page.workspace_id, page.id, nextTitle);
  };

  return (
    <div className="relative h-full w-full overflow-y-auto overflow-x-hidden px-8 pb-20 pt-24 md:px-14">
      <div className="mx-auto flex w-full max-w-[860px] flex-col">
        <input
          key={`${page.id}:${page.title}`}
          defaultValue={page.title}
          onBlur={(event) => void commitTitle(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void commitTitle(event.currentTarget.value);
              (event.currentTarget as HTMLInputElement).blur();
            }

            if (event.key === 'Escape') {
              event.currentTarget.value = page.title;
              (event.currentTarget as HTMLInputElement).blur();
            }
          }}
          placeholder="Untitled"
          className="mb-8 w-full bg-transparent text-[44px] font-black tracking-[-0.06em] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]/45 md:text-[62px]"
        />

        <DocumentEditor
          value={documentValue}
          onChange={(nextValue) => updateDraftContent(page.id, nextValue)}
          className="min-h-[72vh]"
          placeholder="Start writing..."
        />

        {draft?.error ? (
          <p className="mt-6 text-[12px] font-medium text-amber-300">
            {draft.error}
          </p>
        ) : null}
      </div>
    </div>
  );
};
