import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronRight, FileText, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { usePageDocumentStore } from '../../store/usePageDocumentStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { extractDocumentOutline, normalizeDocumentContent } from '../../lib/document';
import {
  buildWorkspacePageTree,
  getWorkspacePageAncestorIds,
  type WorkspacePageTreeNode,
} from '../../store/workspaceStoreUtils';
import type { WorkspacePage } from '../../types/page';

export const DOCUMENT_PAGE_INSPECTOR_WIDTH_CLASS = 'w-72';

interface DocumentPageInspectorProps {
  workspaceId: string;
  page: WorkspacePage;
  pages: WorkspacePage[];
  activeOutlineId?: string | null;
  onOutlineNavigate?: (headingIndex: number) => void;
  onRenamePage?: (workspaceId: string, pageId: string, title: string) => void;
  onDeletePageRequest?: (workspaceId: string, pageId: string) => void;
}

const PAGE_INDENT_PX = 14;
const INSPECTOR_MIN_WIDTH = 288;
const INSPECTOR_MAX_WIDTH = 520;

export const DocumentPageInspector: React.FC<DocumentPageInspectorProps> = ({
  workspaceId,
  page,
  pages,
  activeOutlineId: activeOutlineIdProp = null,
  onOutlineNavigate,
  onRenamePage,
  onDeletePageRequest,
}) => {
  const createPage = useWorkspaceStore((state) => state.createPage);
  const draft = usePageDocumentStore((state) => state.draftsByPageId[page.id]);
  const setActivePage = useWorkspaceUIStore((state) => state.setActivePage);
  const [expandedPageIds, setExpandedPageIds] = useState<Record<string, boolean>>({});
  const [creatingParentPageId, setCreatingParentPageId] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pageMenuOpenId, setPageMenuOpenId] = useState<string | null>(null);
  const [isBreadcrumbMenuOpen, setIsBreadcrumbMenuOpen] = useState(false);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editPageValue, setEditPageValue] = useState('');
  const [inspectorWidth, setInspectorWidth] = useState(288);
  const [resizeState, setResizeState] = useState<{ pointerId: number; startX: number; startWidth: number } | null>(null);
  const [isDocumentsSectionExpanded, setIsDocumentsSectionExpanded] = useState(true);
  const [isOutlineSectionExpanded, setIsOutlineSectionExpanded] = useState(true);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const documentValue = useMemo(
    () => normalizeDocumentContent(draft?.content ?? page.document_state?.content ?? null),
    [draft?.content, page.document_state?.content],
  );
  const outline = useMemo(() => extractDocumentOutline(documentValue), [documentValue]);
  const hasOutline = outline.length > 0;

  const documentPages = useMemo(
    () => pages.filter((candidate) => !candidate.archived_at && candidate.kind === 'document'),
    [pages],
  );
  const ancestorIds = useMemo(
    () => getWorkspacePageAncestorIds(documentPages, page.id),
    [documentPages, page.id],
  );
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const filteredOutline = useMemo(() => {
    if (!normalizedSearchQuery) {
      return outline;
    }

    return outline.filter((item) => item.text.toLowerCase().includes(normalizedSearchQuery));
  }, [normalizedSearchQuery, outline]);
  const currentPath = useMemo(() => {
    const pagesById = new Map(documentPages.map((candidate) => [candidate.id, candidate]));
    return [...ancestorIds, page.id]
      .map((pageId) => pagesById.get(pageId))
      .filter((candidate): candidate is WorkspacePage => Boolean(candidate));
  }, [ancestorIds, documentPages, page.id]);
  const breadcrumbSegments = useMemo(() => {
    if (currentPath.length <= 4) {
      return {
        leading: currentPath,
        hidden: [] as WorkspacePage[],
        trailing: [] as WorkspacePage[],
      };
    }

    return {
      leading: [currentPath[0]],
      hidden: currentPath.slice(1, -2),
      trailing: currentPath.slice(-2),
    };
  }, [currentPath]);
  const documentTree = useMemo(() => {
    const fullTree = buildWorkspacePageTree(documentPages, null);
    if (!normalizedSearchQuery) {
      return fullTree;
    }

    const filterNode = (node: WorkspacePageTreeNode): WorkspacePageTreeNode | null => {
      const filteredChildren = node.children
        .map(filterNode)
        .filter((candidate): candidate is WorkspacePageTreeNode => candidate !== null);
      const matchesSelf = node.page.title.toLowerCase().includes(normalizedSearchQuery);

      if (!matchesSelf && filteredChildren.length === 0) {
        return null;
      }

      return {
        ...node,
        children: filteredChildren,
      };
    };

    return fullTree
      .map(filterNode)
      .filter((candidate): candidate is WorkspacePageTreeNode => candidate !== null);
  }, [documentPages, normalizedSearchQuery]);

  useEffect(() => {
    setExpandedPageIds((current) => {
      const next = { ...current };
      for (const ancestorId of ancestorIds) {
        next[ancestorId] = true;
      }
      next[page.id] = true;
      return next;
    });
  }, [ancestorIds, page.id]);

  useEffect(() => {
    if (!isSearchOpen) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 20);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isSearchOpen]);

  useEffect(() => {
    setIsOutlineSectionExpanded(hasOutline);
  }, [hasOutline, page.id]);

  useEffect(() => {
    const handleGlobalClick = () => {
      if (pageMenuOpenId !== null) {
        setPageMenuOpenId(null);
      }
      if (isBreadcrumbMenuOpen) {
        setIsBreadcrumbMenuOpen(false);
      }
    };

    if (pageMenuOpenId !== null || isBreadcrumbMenuOpen) {
      document.addEventListener('click', handleGlobalClick);
    }

    return () => document.removeEventListener('click', handleGlobalClick);
  }, [isBreadcrumbMenuOpen, pageMenuOpenId]);

  useEffect(() => {
    if (!resizeState) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== resizeState.pointerId) {
        return;
      }

      const deltaX = resizeState.startX - event.clientX;
      const nextWidth = Math.min(
        INSPECTOR_MAX_WIDTH,
        Math.max(INSPECTOR_MIN_WIDTH, resizeState.startWidth + deltaX),
      );
      setInspectorWidth(nextWidth);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (event.pointerId !== resizeState.pointerId) {
        return;
      }
      setResizeState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [resizeState]);

  const handleCloseSearch = () => {
    setIsSearchOpen(false);
    setSearchQuery('');
  };

  const handleSavePageRename = (pageId: string) => {
    if (editPageValue.trim() && onRenamePage) {
      onRenamePage(workspaceId, pageId, editPageValue.trim());
    }
    setEditingPageId(null);
  };

  const handleCreateChildDocument = async (parentPageId: string) => {
    setCreatingParentPageId(parentPageId);
    try {
      await createPage(workspaceId, {
        kind: 'document',
        title: 'Untitled',
        parentPageId,
      });
      setExpandedPageIds((current) => ({
        ...current,
        [parentPageId]: true,
      }));
    } finally {
      setCreatingParentPageId(null);
    }
  };

  const toggleExpanded = (pageId: string) => {
    setExpandedPageIds((current) => ({
      ...current,
      [pageId]: !current[pageId],
    }));
  };

  const handleTogglePageMenu = (event: React.MouseEvent, pageId: string) => {
    event.stopPropagation();
    setPageMenuOpenId(pageMenuOpenId === pageId ? null : pageId);
  };

  const handleToggleBreadcrumbMenu = (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsBreadcrumbMenuOpen((current) => !current);
  };

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setResizeState({
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: inspectorWidth,
    });
  };

  const activeOutlineId = activeOutlineIdProp ?? outline[0]?.id ?? null;

  const renderTreeNode = (node: WorkspacePageTreeNode, depth: number): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedPageIds[node.page.id] ?? node.page.id === page.id;
    const isActive = node.page.id === page.id;
    const isCreatingChild = creatingParentPageId === node.page.id;
    const isPageMenuOpen = pageMenuOpenId === node.page.id;
    const ChevronIcon = isExpanded ? ChevronDown : ChevronRight;

    return (
      <div
        key={node.page.id}
        className="relative space-y-1"
        style={depth > 0 ? { marginLeft: `${PAGE_INDENT_PX}px` } : undefined}
      >
        <div
          className="group/tree-node relative flex h-10 items-center rounded-full pr-1 transition-colors duration-200"
        >
          <div
            className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-full px-3 pr-10 transition-colors duration-200"
            style={isActive ? { background: 'var(--accent-color-transparent)' } : undefined}
          >
            <button
              type="button"
              onClick={() => {
                if (hasChildren) {
                  toggleExpanded(node.page.id);
                }
              }}
              className="relative flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-sm"
              aria-label={hasChildren ? (isExpanded ? `Collapse ${node.page.title}` : `Expand ${node.page.title}`) : `No children for ${node.page.title}`}
              aria-expanded={hasChildren ? isExpanded : undefined}
              disabled={!hasChildren}
            >
              <FileText
                size={16}
                className={`absolute transition-all duration-150 ${hasChildren ? 'opacity-100 group-hover/tree-node:opacity-0' : 'opacity-100'} ${isActive ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)] group-hover/tree-node:text-[var(--text-primary)]'}`}
              />
              {hasChildren ? (
                <ChevronIcon
                  size={14}
                  strokeWidth={2.2}
                  className="absolute opacity-0 transition-all duration-150 group-hover/tree-node:opacity-100"
                  style={{
                    color: isActive ? 'var(--accent-color)' : 'var(--text-secondary)',
                  }}
                />
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActivePage(workspaceId, node.page.id)}
              className="flex h-10 min-w-0 flex-1 items-center gap-2.5 pl-0 text-left transition-colors duration-200"
              title={node.page.title || 'Untitled'}
            >
              {editingPageId === node.page.id ? (
                <input
                  autoFocus
                  value={editPageValue}
                  onChange={(event) => setEditPageValue(event.target.value)}
                  onBlur={() => handleSavePageRename(node.page.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') handleSavePageRename(node.page.id);
                    if (event.key === 'Escape') {
                      setEditingPageId(null);
                    }
                  }}
                  onClick={(event) => event.stopPropagation()}
                  className="w-full bg-transparent border-b px-1 text-[13px] font-medium text-[var(--text-primary)] outline-none"
                  style={{ borderBottomColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.46)' }}
                />
              ) : (
                <span
                  title={node.page.title || 'Untitled'}
                  className={`block min-w-0 truncate text-[13px] transition-colors duration-200 ${isActive ? 'font-semibold text-[var(--accent-color)]' : 'font-medium text-[var(--text-secondary)] group-hover/tree-node:text-[var(--text-primary)]'}`}
                >
                  {node.page.title || 'Untitled'}
                </span>
              )}
            </button>
          </div>

          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
            <button
              type="button"
              onClick={(event) => handleTogglePageMenu(event, node.page.id)}
              className={`rounded-[6px] p-1 text-[var(--text-secondary)] transition-all duration-200 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] ${isPageMenuOpen ? 'opacity-100 bg-[var(--bg-surface)] text-[var(--text-primary)]' : 'opacity-0 group-hover/tree-node:opacity-100'}`}
              aria-label={`Open ${node.page.title} menu`}
            >
              <MoreHorizontal size={16} />
            </button>
            <button
              type="button"
              onClick={() => void handleCreateChildDocument(node.page.id)}
              className={`rounded-[6px] p-1 text-[var(--text-secondary)] opacity-0 transition-all duration-200 group-hover/tree-node:opacity-100 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] ${isCreatingChild ? 'opacity-100' : ''}`}
              aria-label={`Create subdocument inside ${node.page.title}`}
              title="New subdocument"
              disabled={isCreatingChild}
            >
              <Plus size={16} strokeWidth={2.2} />
            </button>
          </div>
          {isPageMenuOpen && (
            <div
              className="absolute right-2 top-8 z-[70] w-36 backdrop-blur-xl border shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-right"
              style={{
                background: 'var(--surface-3)',
                borderColor: 'var(--surface-border)',
              }}
            >
              <MenuAction
                icon={<Pencil size={13} />}
                label="Rename"
                onClick={() => {
                  setEditingPageId(node.page.id);
                  setEditPageValue(node.page.title);
                  setPageMenuOpenId(null);
                }}
              />
              <div className="h-px my-1" style={{ background: 'var(--surface-border)' }} />
              <MenuAction
                icon={<Trash2 size={13} />}
                label="Delete"
                isDanger
                onClick={() => {
                  onDeletePageRequest?.(workspaceId, node.page.id);
                  setPageMenuOpenId(null);
                }}
              />
            </div>
          )}
        </div>

        {hasChildren && isExpanded ? (
          <div className="space-y-1">
            {node.children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <motion.aside
      initial={{ x: 288, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 288, opacity: 0 }}
      transition={{
        x: { type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] },
        opacity: { duration: 0.18, ease: 'easeOut' },
      }}
      style={{
        width: `${inspectorWidth}px`,
        WebkitBackdropFilter: 'blur(var(--app-glass-blur, 20px))',
        backdropFilter: 'blur(var(--app-glass-blur, 20px))',
        background: 'linear-gradient(to bottom, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6))',
        borderLeftColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)',
      }}
      className="absolute right-0 top-0 z-[60] flex h-full select-none flex-col border-l pt-[60px] shadow-[-4px_0_24px_rgba(0,0,0,0.02)]"
      aria-label="Document inspector"
    >
      <div
        className="absolute left-0 top-0 h-full w-3 -translate-x-1/2 cursor-ew-resize"
        onPointerDown={startResize}
        aria-hidden="true"
      >
        <div className="absolute left-1/2 top-1/2 h-16 w-px -translate-x-1/2 -translate-y-1/2 bg-[var(--text-secondary)]/10 transition group-hover:bg-[var(--text-secondary)]/20" />
      </div>
      <div className="px-4 mb-5 space-y-1">
        <div className="relative flex h-10 items-center overflow-hidden rounded-full px-3 text-[13px] font-medium text-[var(--text-secondary)]">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
            {breadcrumbSegments.leading.map((pathPage, index) => (
              <React.Fragment key={pathPage.id}>
                {index > 0 ? <span className="text-[var(--text-secondary)]/55">{'>'}</span> : null}
                <button
                  type="button"
                  onClick={() => setActivePage(workspaceId, pathPage.id)}
                  title={pathPage.title || 'Untitled'}
                  className={`max-w-[128px] truncate transition-colors ${pathPage.id === page.id
                    ? 'font-bold text-[var(--text-secondary)]'
                    : 'hover:text-[var(--text-primary)]'
                    }`}
                >
                  {pathPage.title || 'Untitled'}
                </button>
              </React.Fragment>
            ))}

            {breadcrumbSegments.hidden.length > 0 ? (
              <>
                <span className="text-[var(--text-secondary)]/55">{'>'}</span>
                <button
                  type="button"
                  onClick={handleToggleBreadcrumbMenu}
                  className="shrink-0 rounded-md px-1 transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  aria-label="Show hidden path segments"
                >
                  ...
                </button>
              </>
            ) : null}

            {breadcrumbSegments.trailing.map((pathPage) => (
              <React.Fragment key={pathPage.id}>
                <span className="text-[var(--text-secondary)]/55">{'>'}</span>
                <button
                  type="button"
                  onClick={() => setActivePage(workspaceId, pathPage.id)}
                  title={pathPage.title || 'Untitled'}
                  className={`max-w-[128px] truncate transition-colors ${pathPage.id === page.id
                      ? 'font-bold text-[var(--text-secondary)]'
                      : 'hover:text-[var(--text-primary)]'
                    }`}
                >
                  {pathPage.title || 'Untitled'}
                </button>
              </React.Fragment>
            ))}
          </div>

          {isBreadcrumbMenuOpen && breadcrumbSegments.hidden.length > 0 ? (
            <div
              className="absolute left-24 top-9 z-[80] w-40 backdrop-blur-xl border shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-left"
              style={{
                background: 'var(--surface-3)',
                borderColor: 'var(--surface-border)',
              }}
            >
              {breadcrumbSegments.hidden.map((pathPage) => (
                <MenuAction
                  key={pathPage.id}
                  icon={<FileText size={13} />}
                  label={pathPage.title || 'Untitled'}
                  onClick={() => {
                    setActivePage(workspaceId, pathPage.id);
                    setIsBreadcrumbMenuOpen(false);
                  }}
                />
              ))}
            </div>
          ) : null}
        </div>

        <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <AnimatePresence mode="wait" initial={false}>
            {isSearchOpen ? (
              <motion.div
                key="document-inspector-search-open"
                initial={{ opacity: 0, scaleX: 0.72, x: -16 }}
                animate={{ opacity: 1, scaleX: 1, x: 0 }}
                exit={{ opacity: 0, scaleX: 0.72, x: -16 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="relative flex h-10 origin-left items-center overflow-hidden rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] text-[var(--text-secondary)] backdrop-blur-xl shadow-lg"
              >
                <div className="flex h-full shrink-0 items-center px-3 text-[var(--text-secondary)]">
                  <Search size={16} strokeWidth={2.2} />
                </div>
                <motion.div
                  key="document-inspector-search-input"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                  className="flex min-w-0 flex-1 items-center"
                >
                  <input
                    autoFocus
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search docs"
                    className="h-10 w-full bg-transparent pl-1 pr-2 text-[13px] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]/70"
                  />
                  <button
                    type="button"
                    onClick={handleCloseSearch}
                    className="mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-300 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] hover:text-[var(--text-primary)]"
                    aria-label="Close search"
                    title="Close search"
                  >
                    <X size={14} strokeWidth={2.2} />
                  </button>
                </motion.div>
              </motion.div>
            ) : (
              <motion.button
                key="document-inspector-search-closed"
                type="button"
                onClick={() => setIsSearchOpen(true)}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="flex h-10 w-full items-center gap-2.5 rounded-full px-3 text-[13px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                aria-label="Search documents"
                title="Search documents"
              >
                <Search
                  size={16}
                  strokeWidth={2.2}
                  className="text-[var(--text-secondary)]"
                />
                <span className="font-medium text-[var(--text-secondary)] transition-colors duration-200">
                  Search
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="custom-scrollbar flex-1 overflow-y-auto px-3 pb-4">
        <div className="space-y-3">
          <InspectorSection
            title="Documents"
            isExpanded={isDocumentsSectionExpanded}
            onToggle={() => setIsDocumentsSectionExpanded((current) => !current)}
          >
            {documentTree.length > 0 ? (
              <div className="space-y-1">
                {documentTree.map((node) => renderTreeNode(node, 0))}
              </div>
            ) : (
              <div className="px-2 py-3 text-[13px] font-medium text-[var(--text-secondary)]">
                No matching documents.
              </div>
            )}
          </InspectorSection>

          <InspectorSection
            title={normalizedSearchQuery ? 'On this document' : 'Outline'}
            isExpanded={isOutlineSectionExpanded}
            onToggle={() => setIsOutlineSectionExpanded((current) => !current)}
          >
            {filteredOutline.length > 0 ? (
              <div className="space-y-1 px-1">
                {filteredOutline.map((item) => {
                  const headingIndex = outline.findIndex((candidate) => candidate.id === item.id);

                  if (headingIndex < 0) {
                    return null;
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOutlineNavigate?.(headingIndex)}
                      className="flex h-9 w-full items-center rounded-full px-3 text-left transition-colors duration-200 hover:bg-[var(--bg-surface-hover)]"
                      style={{
                        ...(item.level > 1 ? { paddingLeft: `${12 + (item.level - 1) * 14}px` } : {}),
                      }}
                      title={item.text}
                    >
                      <span
                        className={`block min-w-0 truncate text-[12px] transition-colors duration-200 ${activeOutlineId === item.id ? 'font-semibold text-[var(--text-primary)]' : 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}
                      >
                        {item.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-3 py-2 text-[12px] font-medium text-[var(--text-secondary)]/85">
                {normalizedSearchQuery
                  ? 'No matching sections in this page.'
                  : 'Add headings to generate an outline.'}
              </div>
            )}
          </InspectorSection>
        </div>
      </div>
    </motion.aside>
  );
};

const InspectorSection = ({
  title,
  isExpanded,
  onToggle,
  children,
}: {
  title: string;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) => (
  <section className="group/inspector-section space-y-2">
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left"
      aria-expanded={isExpanded}
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
        {title}
      </p>
      <span className="flex h-4 w-4 items-center justify-center">
        {isExpanded ? (
          <ChevronDown
            size={14}
            className="opacity-0 transition-opacity duration-150 group-hover/inspector-section:opacity-100 text-[var(--text-secondary)]"
          />
        ) : (
          <ChevronRight
            size={14}
            className="opacity-0 transition-opacity duration-150 group-hover/inspector-section:opacity-100 text-[var(--text-secondary)]"
          />
        )}
      </span>
    </button>

    {isExpanded ? children : null}
  </section>
);

const MenuAction = ({
  icon,
  label,
  isDanger = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  isDanger?: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${isDanger ? 'text-red-500 hover:bg-red-500/10' : 'text-[var(--text-primary)] hover:bg-[var(--surface-1)]'}`}
  >
    {icon} <span>{label}</span>
  </button>
);
