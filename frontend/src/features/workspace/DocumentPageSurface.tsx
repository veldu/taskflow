import React, { useEffect, useMemo, useRef } from 'react';
import { DocumentEditor } from '../../components/editor/DocumentEditor';
import { extractDocumentOutline, normalizeDocumentContent } from '../../lib/document';
import { usePageDocumentStore } from '../../store/usePageDocumentStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { WorkspacePage } from '../../types/page';

interface DocumentPageSurfaceProps {
  page: WorkspacePage;
  outlineNavigationRequest?: {
    pageId: string;
    headingIndex: number;
    requestId: number;
  } | null;
  onActiveOutlineChange?: (outlineId: string | null) => void;
}

export const DocumentPageSurface: React.FC<DocumentPageSurfaceProps> = ({
  page,
  outlineNavigationRequest = null,
  onActiveOutlineChange,
}) => {
  const ensureHydrated = usePageDocumentStore((state) => state.ensureHydrated);
  const updateDraftContent = usePageDocumentStore((state) => state.updateDraftContent);
  const draft = usePageDocumentStore((state) => state.draftsByPageId[page.id]);
  const renamePage = useWorkspaceStore((state) => state.renamePage);
  const persistedViewport = useWorkspaceUIStore((state) => state.pageViewportById[page.id] ?? null);
  const setPageViewport = useWorkspaceUIStore((state) => state.setPageViewport);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const persistViewportTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasRestoredViewportRef = useRef<string | null>(null);
  const restoreFrameRef = useRef<number | null>(null);

  useEffect(() => {
    ensureHydrated(page);
  }, [ensureHydrated, page]);

  const documentValue = useMemo(
    () => normalizeDocumentContent(draft?.content ?? page.document_state?.content ?? null),
    [draft?.content, page.document_state?.content],
  );
  const outline = useMemo(() => extractDocumentOutline(documentValue), [documentValue]);

  useEffect(() => {
    const surfaceElement = surfaceRef.current;
    if (!surfaceElement || hasRestoredViewportRef.current === page.id) {
      return;
    }

    const restoreViewport = () => {
      const currentSurface = surfaceRef.current;
      if (!currentSurface) {
        return;
      }

      currentSurface.scrollLeft = persistedViewport?.x ?? 0;
      currentSurface.scrollTop = persistedViewport?.y ?? 0;
      hasRestoredViewportRef.current = page.id;
    };

    const firstFrame = window.requestAnimationFrame(() => {
      restoreFrameRef.current = window.requestAnimationFrame(() => {
        restoreViewport();
        restoreFrameRef.current = null;
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (restoreFrameRef.current !== null) {
        window.cancelAnimationFrame(restoreFrameRef.current);
        restoreFrameRef.current = null;
      }
    };
  }, [page.id, persistedViewport?.x, persistedViewport?.y]);

  useEffect(() => {
    const surfaceElement = surfaceRef.current;
    if (!surfaceElement) {
      return;
    }

    const persistViewport = () => {
      setPageViewport(page.id, {
        x: surfaceElement.scrollLeft,
        y: surfaceElement.scrollTop,
        zoom: persistedViewport?.zoom ?? 1,
      });
    };

    const scheduleViewportPersistence = () => {
      if (persistViewportTimeoutRef.current) {
        window.clearTimeout(persistViewportTimeoutRef.current);
      }

      persistViewportTimeoutRef.current = window.setTimeout(() => {
        persistViewportTimeoutRef.current = null;
        persistViewport();
      }, 120);
    };

    surfaceElement.addEventListener('scroll', scheduleViewportPersistence, { passive: true });

    return () => {
      surfaceElement.removeEventListener('scroll', scheduleViewportPersistence);
      if (persistViewportTimeoutRef.current) {
        window.clearTimeout(persistViewportTimeoutRef.current);
        persistViewportTimeoutRef.current = null;
      }
      persistViewport();
    };
  }, [page.id, persistedViewport?.zoom, setPageViewport]);

  useEffect(() => {
    if (outline.length === 0) {
      onActiveOutlineChange?.(null);
      return;
    }

    const surfaceElement = surfaceRef.current;
    if (!surfaceElement) {
      return;
    }

    const getHeadingElements = () => Array.from(
      surfaceElement.querySelectorAll<HTMLHeadingElement>('.document-editor-prosemirror h1, .document-editor-prosemirror h2, .document-editor-prosemirror h3'),
    );

    let frameId: number | null = null;

    const updateActiveHeading = () => {
      const headingElements = getHeadingElements();
      if (headingElements.length === 0) {
        return;
      }

      const containerRect = surfaceElement.getBoundingClientRect();
      const activationY = containerRect.top + 140;
      let activeIndex = 0;

      for (let index = 0; index < headingElements.length; index += 1) {
        const rect = headingElements[index].getBoundingClientRect();
        if (rect.top <= activationY) {
          activeIndex = index;
        } else {
          break;
        }
      }

      onActiveOutlineChange?.(outline[activeIndex]?.id ?? null);
    };

    const scheduleActiveHeadingUpdate = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      frameId = window.requestAnimationFrame(updateActiveHeading);
    };

    scheduleActiveHeadingUpdate();
    surfaceElement.addEventListener('scroll', scheduleActiveHeadingUpdate, { passive: true });
    window.addEventListener('resize', scheduleActiveHeadingUpdate);

    return () => {
      surfaceElement.removeEventListener('scroll', scheduleActiveHeadingUpdate);
      window.removeEventListener('resize', scheduleActiveHeadingUpdate);
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [onActiveOutlineChange, outline, page.id]);

  useEffect(() => {
    if (!outlineNavigationRequest || outlineNavigationRequest.pageId !== page.id) {
      return;
    }

    const surfaceElement = surfaceRef.current;
    if (!surfaceElement) {
      return;
    }

    const headingElements = surfaceElement.querySelectorAll<HTMLElement>(
      '.document-editor-prosemirror h1, .document-editor-prosemirror h2, .document-editor-prosemirror h3',
    );
    const target = headingElements[outlineNavigationRequest.headingIndex];

    if (!target) {
      return;
    }

    const surfaceRect = surfaceElement.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = Math.max(
      0,
      surfaceElement.scrollTop + (targetRect.top - surfaceRect.top) - 104,
    );

    surfaceElement.scrollTo({
      top: nextTop,
      behavior: 'smooth',
    });
  }, [outlineNavigationRequest, page.id]);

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
    <div ref={surfaceRef} className="relative h-full w-full overflow-y-auto overflow-x-hidden px-8 pb-20 pt-24 md:px-14">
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
          className="mb-8 w-full bg-transparent text-[44px] font-black tracking-[-0.06em] text-[var(--document-text-primary)] outline-none placeholder:text-[var(--document-text-secondary)] md:text-[62px]"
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
