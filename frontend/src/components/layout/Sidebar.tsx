import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronRight, Circle, FileText, House, LayoutPanelTop, MoreHorizontal, Pencil, Pin, Plus, Search, Settings, Trash2, X } from 'lucide-react';
import type { Workspace } from '../../types/workspace';
import type { WorkspacePage } from '../../types/page';
import { getWorkspaceSidebarPages } from '../../store/workspaceStoreUtils';

interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activePageId: string | null;
  isHomeActive?: boolean;
  onSelectWorkspace: (id: string) => void;
  onSelectPage?: (workspaceId: string, pageId: string) => void;
  onCreatePage?: (workspaceId: string, kind: 'whiteboard' | 'document') => void;
  onCreateWorkspace?: () => void;
  onGoHome?: () => void;
  onOpenSettings?: () => void;
  onTogglePin?: (id: string, currentPinStatus: boolean) => void;
  onRenameWorkspace?: (id: string, newName: string) => void;
  onDeleteRequest?: (id: string) => void;
  onRenamePage?: (workspaceId: string, pageId: string, newName: string) => void;
  onReorderPagesWithinWorkspace?: (workspaceId: string, pageId: string, targetIndex: number) => void;
  onDeletePageRequest?: (workspaceId: string, pageId: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaces,
  activeWorkspaceId,
  activePageId,
  isHomeActive = false,
  onSelectWorkspace,
  onSelectPage,
  onCreatePage,
  onCreateWorkspace,
  onGoHome,
  onOpenSettings,
  onTogglePin,
  onRenameWorkspace,
  onDeleteRequest,
  onRenamePage,
  onReorderPagesWithinWorkspace,
  onDeletePageRequest,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [createPageMenuOpenId, setCreatePageMenuOpenId] = useState<string | null>(null);
  const [pageMenuOpenId, setPageMenuOpenId] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editingPageWorkspaceId, setEditingPageWorkspaceId] = useState<string | null>(null);
  const [expandedWorkspaceIds, setExpandedWorkspaceIds] = useState<string[]>(() => (
    activeWorkspaceId ? [activeWorkspaceId] : []
  ));
  const [editValue, setEditValue] = useState("");
  const [editPageValue, setEditPageValue] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const hasActiveSearch = normalizedSearchQuery.length > 0;
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const filteredWorkspaces = useMemo(() => {
    if (!hasActiveSearch) {
      return workspaces;
    }

    return workspaces.filter((workspace) => {
      const workspaceMatches = workspace.name.toLowerCase().includes(normalizedSearchQuery);
      const pageMatches = getWorkspaceSidebarPages(workspace).some((page) => page.title.toLowerCase().includes(normalizedSearchQuery));
      return workspaceMatches || pageMatches;
    });
  }, [hasActiveSearch, normalizedSearchQuery, workspaces]);

  const handleSaveRename = (id: string) => {
    if (editValue.trim() && onRenameWorkspace) {
      onRenameWorkspace(id, editValue.trim());
    }
    setEditingId(null);
  };

  const handleSavePageRename = (workspaceId: string, pageId: string) => {
    if (editPageValue.trim() && onRenamePage) {
      onRenamePage(workspaceId, pageId, editPageValue.trim());
    }
    setEditingPageId(null);
    setEditingPageWorkspaceId(null);
  };

  useEffect(() => {
    const handleGlobalClick = () => {
      if (menuOpenId !== null) setMenuOpenId(null);
      if (createPageMenuOpenId !== null) setCreatePageMenuOpenId(null);
      if (pageMenuOpenId !== null) setPageMenuOpenId(null);
    };
    if (menuOpenId !== null || createPageMenuOpenId !== null || pageMenuOpenId !== null) {
      document.addEventListener('click', handleGlobalClick);
    }
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [createPageMenuOpenId, menuOpenId, pageMenuOpenId]);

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

  const handleCloseSearch = () => {
    setIsSearchOpen(false);
    setSearchQuery('');
  };

  const handleToggleMenu = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setCreatePageMenuOpenId(null);
    setPageMenuOpenId(null);
    setMenuOpenId(menuOpenId === id ? null : id);
  };

  const handleToggleCreatePageMenu = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setMenuOpenId(null);
    setPageMenuOpenId(null);
    setCreatePageMenuOpenId(createPageMenuOpenId === id ? null : id);
  };

  const handleTogglePageMenu = (e: React.MouseEvent, pageId: string) => {
    e.stopPropagation();
    setMenuOpenId(null);
    setCreatePageMenuOpenId(null);
    setPageMenuOpenId(pageMenuOpenId === pageId ? null : pageId);
  };

  const handleToggleWorkspaceExpanded = (e: React.MouseEvent, workspaceId: string) => {
    e.stopPropagation();
    setExpandedWorkspaceIds((current) => (
      current.includes(workspaceId)
        ? current.filter((id) => id !== workspaceId)
        : [...current, workspaceId]
    ));
  };

  return (
    <motion.aside
      initial={{ x: -260, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -260, opacity: 0 }}
      transition={{
        x: { type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] },
        opacity: { duration: 0.18, ease: 'easeOut' },
      }}
      style={{
        WebkitBackdropFilter: 'blur(var(--app-glass-blur, 20px))',
        backdropFilter: 'blur(var(--app-glass-blur, 20px))',
        background: 'linear-gradient(to bottom, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6))',
        borderRightColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)',
      }}
      className="
        absolute top-0 left-0 h-full w-64 
        flex flex-col pt-[60px] z-[60] select-none
        border-r shadow-[4px_0_24px_rgba(0,0,0,0.02)]
      "
    >
      <div className="px-4 mb-5 space-y-1">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            className={`flex h-10 w-full items-center gap-2.5 rounded-full px-3 text-[13px] transition-colors ${isHomeActive
                ? 'bg-[var(--accent-color-transparent)]'
                : 'hover:bg-[var(--bg-surface-hover)]'
              }`}
          >
            <House
              size={16}
              strokeWidth={2.2}
              className={isHomeActive ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)]'}
            />
            <span
              className={`transition-colors duration-200 ${isHomeActive
                  ? 'font-semibold text-[var(--accent-color)]'
                  : 'font-medium text-[var(--text-secondary)]'
                }`}
            >
              Home
            </span>
          </button>
        ) : null}

        <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <AnimatePresence mode="wait" initial={false}>
            {isSearchOpen ? (
              <motion.div
                key="sidebar-search-open"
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
                  key="sidebar-search-input"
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
                    placeholder="Search workspaces or pages"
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
                key="sidebar-search-closed"
                type="button"
                onClick={() => setIsSearchOpen(true)}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="flex h-10 w-full items-center gap-2.5 rounded-full px-3 text-[13px] transition-colors hover:bg-[var(--bg-surface-hover)]"
                aria-label="Search workspaces and pages"
                title="Search workspaces and pages"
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

      <div className="flex-1 px-3 space-y-2 overflow-y-auto no-scrollbar">
        <div className="group/my-spaces mb-2 flex items-center justify-between px-3">
          <p className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-[0.14em]">My Spaces</p>
          <button
            type="button"
            onClick={onCreateWorkspace}
            className="flex h-5 w-5 items-center justify-center rounded-md text-[var(--text-secondary)] opacity-0 transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] group-hover/my-spaces:opacity-100"
            title="New space"
            aria-label="New space"
          >
            <Plus size={13} strokeWidth={2.4} />
          </button>
        </div>

        {filteredWorkspaces.length === 0 ? (
          <div
            className="mx-1 rounded-[18px] border px-4 py-4 text-[13px] font-medium text-[var(--text-secondary)]"
            style={{
              borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.26)',
              background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)',
            }}
          >
            {hasActiveSearch ? 'No matching workspaces or pages.' : 'No workspaces yet.'}
          </div>
        ) : filteredWorkspaces.map((ws) => {
          const isActive = activeWorkspaceId === ws.id;
          const isMenuOpen = menuOpenId === ws.id;
          const isCreatePageMenuOpen = createPageMenuOpenId === ws.id;
          const isExpanded = expandedWorkspaceIds.includes(ws.id);
          const sidebarPages = getWorkspaceSidebarPages(ws);
          const visiblePages = hasActiveSearch
            ? sidebarPages.filter((page) => page.title.toLowerCase().includes(normalizedSearchQuery))
            : sidebarPages;
          const workspaceMatchesSearch = hasActiveSearch
            ? ws.name.toLowerCase().includes(normalizedSearchQuery)
            : false;
          const shouldForceExpanded = hasActiveSearch && visiblePages.length > 0;
          const shouldShowPages = (isExpanded || shouldForceExpanded) && visiblePages.length > 0;
          const ChevronIcon = isExpanded || shouldForceExpanded ? ChevronDown : ChevronRight;
          const handlePageDragEnd = ({ active, over }: DragEndEvent) => {
            if (!over) {
              return;
            }

            const activeData = active.data.current;
            const overData = over.data.current;
            if (
              activeData?.type !== 'workspace-page'
              || overData?.type !== 'workspace-page-drop'
              || activeData.workspaceId !== ws.id
              || overData.workspaceId !== ws.id
            ) {
              return;
            }

            const draggedPageId = String(activeData.pageId);
            const targetIndex = Number(overData.index ?? -1);
            if (targetIndex < 0) {
              return;
            }

            onReorderPagesWithinWorkspace?.(ws.id, draggedPageId, targetIndex);
          };

          return (
            <div key={ws.id} className="space-y-1">
              <div
                onClick={() => {
                  onSelectWorkspace(ws.id);
                }}
                className="relative flex h-10 items-center justify-between rounded-full px-3 cursor-pointer transition-colors duration-200 group"
              >
                <div className="flex min-w-0 items-center gap-2.5 overflow-hidden">
                  <button
                    type="button"
                    onClick={(event) => handleToggleWorkspaceExpanded(event, ws.id)}
                    className="relative flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-sm"
                    aria-label={isExpanded ? `Collapse ${ws.name}` : `Expand ${ws.name}`}
                    aria-expanded={isExpanded}
                  >
                    <Circle
                      size={11}
                      strokeWidth={2}
                      className="absolute opacity-100 transition-all duration-150 group-hover:opacity-0"
                      style={{
                        color: isActive
                          ? 'var(--accent-color)'
                          : 'color-mix(in srgb, var(--text-secondary) 55%, transparent)',
                        fill: isActive ? 'var(--accent-color)' : 'transparent',
                      }}
                    />
                    <ChevronIcon
                      size={14}
                      strokeWidth={2.2}
                      className="absolute opacity-0 transition-all duration-150 group-hover:opacity-100"
                      style={{
                        color: isActive ? 'var(--accent-color)' : 'var(--text-secondary)',
                      }}
                    />
                  </button>

                  <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                    {editingId === ws.id ? (
                      <input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => handleSaveRename(ws.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(ws.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="text-[13px] bg-transparent outline-none border-b text-[var(--text-primary)] font-semibold w-full px-1"
                        style={{ borderBottomColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.46)' }}
                      />
                    ) : (
                      <div className="min-w-0 overflow-hidden pr-1">
                        <span
                          className={`block truncate text-[13px] font-medium transition-colors duration-200 group-hover:text-[var(--text-primary)] ${workspaceMatchesSearch ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                        >
                          {ws.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  {ws.is_pinned && (
                    <Pin
                      size={12}
                      className={isActive ? 'text-[var(--accent-color)] fill-current opacity-80 -rotate-45' : 'text-[var(--text-secondary)] fill-current opacity-70 -rotate-45'}
                    />
                  )}
                  <button
                    type="button"
                    onClick={(e) => handleToggleMenu(e, ws.id)}
                    className={`p-1 rounded-[6px] transition-all duration-200 z-10 ${isMenuOpen ? '' : 'opacity-0 group-hover:opacity-100'} text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]`}
                    style={isMenuOpen ? { background: 'var(--bg-surface)', color: 'var(--text-primary)' } : undefined}
                    aria-label={`Open ${ws.name} menu`}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleToggleCreatePageMenu(e, ws.id)}
                    className={`p-1 rounded-[6px] transition-all duration-200 z-10 ${isCreatePageMenuOpen ? '' : 'opacity-0 group-hover:opacity-100'} text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]`}
                    style={isCreatePageMenuOpen ? { background: 'var(--bg-surface)', color: 'var(--text-primary)' } : undefined}
                    aria-label={`Create page in ${ws.name}`}
                  >
                    <Plus size={13} strokeWidth={2.4} />
                  </button>
                </div>
                {isMenuOpen && (
                  <div
                    className="absolute right-10 top-8 z-[70] w-36 backdrop-blur-xl border shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-right"
                    style={{
                      background: 'var(--surface-3)',
                      borderColor: 'var(--surface-border)',
                    }}
                  >
                    <MenuAction
                      icon={<Pin size={13} className={ws.is_pinned ? "fill-current" : ""} />}
                      label={ws.is_pinned ? "Unpin Space" : "Pin Space"}
                      onClick={() => {
                        onTogglePin?.(ws.id, ws.is_pinned || false);
                        setMenuOpenId(null);
                      }}
                    />
                    <MenuAction
                      icon={<Pencil size={13} />}
                      label="Rename"
                      onClick={() => {
                        setEditingId(ws.id);
                        setEditValue(ws.name);
                        setMenuOpenId(null);
                      }}
                    />
                    <div className="h-px my-1" style={{ background: 'var(--surface-border)' }} />
                    <MenuAction
                      icon={<Trash2 size={13} />}
                      label="Delete"
                      isDanger
                      onClick={() => {
                        onDeleteRequest?.(ws.id);
                        setMenuOpenId(null);
                      }}
                    />
                  </div>
                )}
                {isCreatePageMenuOpen && (
                  <div
                    className="absolute right-2 top-8 z-[70] w-40 backdrop-blur-xl border shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-right"
                    style={{
                      background: 'var(--surface-3)',
                      borderColor: 'var(--surface-border)',
                    }}
                  >
                    <MenuAction
                      icon={<LayoutPanelTop size={13} />}
                      label="New Whiteboard"
                      onClick={() => {
                        onCreatePage?.(ws.id, 'whiteboard');
                        setCreatePageMenuOpenId(null);
                      }}
                    />
                    <MenuAction
                      icon={<FileText size={13} />}
                      label="New Document"
                      onClick={() => {
                        onCreatePage?.(ws.id, 'document');
                        setCreatePageMenuOpenId(null);
                      }}
                    />
                  </div>
                )}
              </div>

              {shouldShowPages ? (
                <DndContext sensors={sensors} onDragEnd={handlePageDragEnd}>
                  <div className="ml-5 space-y-1">
                    {visiblePages.map((page, index) => {
                    const isActivePage = isActive && page.id === activePageId;
                    const isPageMenuOpen = pageMenuOpenId === page.id;
                    const PageIcon = page.kind === 'document' ? FileText : LayoutPanelTop;

                    return (
                      <SidebarPageRow
                        key={page.id}
                        workspaceId={ws.id}
                        page={page}
                        index={index}
                        dragEnabled={!hasActiveSearch && Boolean(onReorderPagesWithinWorkspace)}
                        isActivePage={isActivePage}
                        isPageMenuOpen={isPageMenuOpen}
                        editingPageId={editingPageId}
                        editingPageWorkspaceId={editingPageWorkspaceId}
                        editPageValue={editPageValue}
                        onEditPageValueChange={setEditPageValue}
                        onSavePageRename={handleSavePageRename}
                        onCancelRename={() => {
                          setEditingPageId(null);
                          setEditingPageWorkspaceId(null);
                        }}
                        onSelectPage={onSelectPage}
                        onTogglePageMenu={handleTogglePageMenu}
                        onStartRename={() => {
                          setEditingPageId(page.id);
                          setEditingPageWorkspaceId(ws.id);
                          setEditPageValue(page.title);
                          setPageMenuOpenId(null);
                        }}
                        onDeletePage={() => {
                          onDeletePageRequest?.(ws.id, page.id);
                          setPageMenuOpenId(null);
                        }}
                        icon={PageIcon}
                      />
                    );
                    })}
                  </div>
                </DndContext>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between px-6 py-5">
        <span className="text-[10px] font-black tracking-[0.18em] text-[var(--text-secondary)] uppercase select-none">
          TaskFlow
        </span>
        {onOpenSettings ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            title="Settings"
            aria-label="Open settings"
          >
            <Settings size={14} strokeWidth={2.2} />
          </button>
        ) : null}
      </div>

      <style>{`.no-scrollbar::-webkit-scrollbar { display: none; } .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}</style>
    </motion.aside>
  );
};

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

const SidebarPageRow = ({
  workspaceId,
  page,
  index,
  dragEnabled,
  isActivePage,
  isPageMenuOpen,
  editingPageId,
  editingPageWorkspaceId,
  editPageValue,
  onEditPageValueChange,
  onSavePageRename,
  onCancelRename,
  onSelectPage,
  onTogglePageMenu,
  onStartRename,
  onDeletePage,
  icon: PageIcon,
}: {
  workspaceId: string;
  page: WorkspacePage;
  index: number;
  dragEnabled: boolean;
  isActivePage: boolean;
  isPageMenuOpen: boolean;
  editingPageId: string | null;
  editingPageWorkspaceId: string | null;
  editPageValue: string;
  onEditPageValueChange: (value: string) => void;
  onSavePageRename: (workspaceId: string, pageId: string) => void;
  onCancelRename: () => void;
  onSelectPage?: (workspaceId: string, pageId: string) => void;
  onTogglePageMenu: (event: React.MouseEvent, pageId: string) => void;
  onStartRename: () => void;
  onDeletePage: () => void;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}) => {
  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `sidebar-page-${workspaceId}-${page.id}`,
    data: {
      type: 'workspace-page',
      workspaceId,
      pageId: page.id,
      index,
    },
  });
  const { setNodeRef: setDropNodeRef, isOver } = useDroppable({
    id: `sidebar-page-drop-${workspaceId}-${page.id}`,
    data: {
      type: 'workspace-page-drop',
      workspaceId,
      pageId: page.id,
      index,
    },
  });

  return (
    <div
      ref={setDropNodeRef}
      className="relative group/page"
    >
      {isOver ? (
        <div
          className="pointer-events-none absolute left-2 right-2 top-0 z-[2] h-px"
          style={{ background: 'var(--accent-color)' }}
        />
      ) : null}
      <div
        ref={setDraggableNodeRef}
        style={{
          transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
          opacity: isDragging ? 0.72 : 1,
        }}
        {...(dragEnabled ? listeners : {})}
        {...(dragEnabled ? attributes : {})}
      >
        <button
          type="button"
          onClick={() => onSelectPage?.(workspaceId, page.id)}
          className="flex h-10 w-full items-center gap-2.5 rounded-full px-3 pr-10 text-left transition-colors duration-200"
          style={isActivePage ? { background: 'var(--accent-color-transparent)' } : undefined}
        >
          <div
            className="flex h-4 w-4 flex-shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <PageIcon
              size={16}
              className={isActivePage ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)] group-hover/page:text-[var(--text-primary)]'}
            />
          </div>
          {editingPageId === page.id && editingPageWorkspaceId === workspaceId ? (
            <input
              autoFocus
              value={editPageValue}
              onChange={(e) => onEditPageValueChange(e.target.value)}
              onBlur={() => onSavePageRename(workspaceId, page.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSavePageRename(workspaceId, page.id);
                if (e.key === 'Escape') {
                  onCancelRename();
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-transparent border-b px-1 text-[13px] font-medium text-[var(--text-primary)] outline-none"
              style={{ borderBottomColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.46)' }}
            />
          ) : (
            <span
              className={`block min-w-0 truncate text-[13px] transition-colors duration-200 ${isActivePage ? 'font-semibold text-[var(--accent-color)]' : 'font-medium text-[var(--text-secondary)] group-hover/page:text-[var(--text-primary)]'}`}
            >
              {page.title}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={(e) => onTogglePageMenu(e, page.id)}
          className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-[6px] transition-all duration-200 ${isPageMenuOpen ? 'opacity-100' : 'opacity-0 group-hover/page:opacity-100'} ${isActivePage ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'}`}
          style={isPageMenuOpen ? { background: 'var(--bg-surface)', color: isActivePage ? 'var(--accent-color)' : 'var(--text-primary)' } : undefined}
          aria-label={`Open ${page.title} menu`}
        >
          <MoreHorizontal size={16} />
        </button>
        {isPageMenuOpen ? (
          <div
            className="absolute right-2 top-8 z-[70] w-36 overflow-hidden rounded-xl border p-1 shadow-xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100 origin-top-right"
            style={{
              background: 'var(--surface-3)',
              borderColor: 'var(--surface-border)',
            }}
          >
            <MenuAction
              icon={<Pencil size={13} />}
              label="Rename"
              onClick={onStartRename}
            />
            <div className="h-px my-1" style={{ background: 'var(--surface-border)' }} />
            <MenuAction
              icon={<Trash2 size={13} />}
              label="Delete"
              isDanger
              onClick={onDeletePage}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};
