import React, { useEffect, useMemo, useState } from 'react';
import { Circle, FileText, House, LayoutPanelTop, MoreHorizontal, Pencil, Pin, Plus, Settings, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import type { WorkspacePage } from '../../types/page';
import type { Workspace } from '../../types/workspace';

interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activeWorkspace: Workspace | null;
  activePageId: string | null;
  isHomeActive?: boolean;
  onSelectWorkspace: (id: string) => void;
  onSelectPage?: (pageId: string) => void;
  onCreatePage?: (kind: 'whiteboard' | 'document') => void;
  onCreateWorkspace?: () => void;
  onGoHome?: () => void;
  onOpenSettings?: () => void;
  onTogglePin?: (id: string, currentPinStatus: boolean) => void;
  onRenameWorkspace?: (id: string, newName: string) => void;
  onDeleteRequest?: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaces,
  activeWorkspaceId,
  activeWorkspace,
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
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const handleSaveRename = (id: string) => {
    if (editValue.trim() && onRenameWorkspace) {
      onRenameWorkspace(id, editValue.trim());
    }
    setEditingId(null);
  };

  useEffect(() => {
    const handleGlobalClick = () => {
      if (menuOpenId !== null) setMenuOpenId(null);
    };
    if (menuOpenId !== null) document.addEventListener('click', handleGlobalClick);
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [menuOpenId]);

  const handleToggleMenu = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setMenuOpenId(menuOpenId === id ? null : id);
  };

  const orderedPages = useMemo<WorkspacePage[]>(
    () => activeWorkspace
      ? [...activeWorkspace.pages]
        .filter((page) => !page.archived_at)
        .sort((left, right) => left.position - right.position)
      : [],
    [activeWorkspace],
  );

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
      <div className="px-4 mb-5">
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
      </div>

      <div className="flex-1 px-3 space-y-2 overflow-y-auto no-scrollbar">
        <div className="mb-2 flex items-center justify-between px-3">
          <p className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-[0.14em]">My Spaces</p>
          <button
            type="button"
            onClick={onCreateWorkspace}
            className="flex h-5 w-5 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            title="New space"
            aria-label="New space"
          >
            <Plus size={13} strokeWidth={2.4} />
          </button>
        </div>

        {workspaces.map((ws) => {
          const isActive = activeWorkspaceId === ws.id;
          const isMenuOpen = menuOpenId === ws.id;
          return (
            <div
              key={ws.id}
              onClick={() => onSelectWorkspace(ws.id)}
              className="relative flex h-10 items-center justify-between rounded-full px-3 cursor-pointer transition-colors duration-200 group"
              style={isActive
                ? {
                  background: 'var(--accent-color-transparent)',
                }
                : isMenuOpen
                  ? { background: 'var(--bg-surface-hover)' }
                  : undefined}
            >
              <div className="flex min-w-0 items-center gap-2.5 overflow-hidden">
                <div
                  className="flex h-4 w-4 flex-shrink-0 items-center justify-center"
                  aria-hidden="true"
                >
                  <Circle
                    size={11}
                    strokeWidth={2}
                    className="transition-colors duration-200"
                    style={{
                      color: isActive
                        ? 'var(--accent-color)'
                        : 'color-mix(in srgb, var(--text-secondary) 55%, transparent)',
                      fill: isActive ? 'var(--accent-color)' : 'transparent',
                    }}
                  />
                </div>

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
                        className={`block text-[13px] truncate transition-colors duration-200 ${isActive ? 'text-[var(--accent-color)] font-semibold' : 'text-[var(--text-secondary)] font-medium group-hover:text-[var(--text-primary)]'}`}
                      >
                        {ws.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {ws.is_pinned && (
                  <Pin
                    size={12}
                    className={isActive ? 'text-[var(--accent-color)] fill-current opacity-80 -rotate-45' : 'text-[var(--text-secondary)] fill-current opacity-70 -rotate-45'}
                  />
                )}
                <button
                  onClick={(e) => handleToggleMenu(e, ws.id)}
                  className={`p-1 rounded-[6px] transition-all duration-200 z-10 ${isMenuOpen ? '' : 'opacity-0 group-hover:opacity-100'} ${isActive ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'}`}
                  style={isMenuOpen ? { background: 'var(--bg-surface)', color: isActive ? 'var(--accent-color)' : 'var(--text-primary)' } : undefined}
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
              {isMenuOpen && (
                <div
                  className="absolute right-2 top-8 z-[70] w-36 backdrop-blur-xl border shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-right"
                  style={{
                    background: 'var(--surface-3)',
                    borderColor: 'var(--surface-border)',
                  }}
                >

                  {/* 1. PIN SPACE */}
                  <MenuAction
                    icon={<Pin size={13} className={ws.is_pinned ? "fill-current" : ""} />}
                    label={ws.is_pinned ? "Unpin Space" : "Pin Space"}
                    onClick={() => {
                      onTogglePin?.(ws.id, ws.is_pinned || false);
                      setMenuOpenId(null);
                    }}
                  />

                  {/* 2. RENAME */}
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

                  {/* 3. DELETE */}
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
            </div>
          );
        })}

        {activeWorkspace ? (
          <div className="mt-6 space-y-2 px-1">
            <div className="flex items-center justify-between px-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                Pages
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCreatePage?.('whiteboard');
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  title="New whiteboard page"
                >
                  <LayoutPanelTop size={13} />
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCreatePage?.('document');
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  title="New document page"
                >
                  <FileText size={13} />
                </button>
              </div>
            </div>

            {orderedPages.map((page) => {
              const isActivePage = page.id === activePageId;
              const PageIcon = page.kind === 'document' ? FileText : LayoutPanelTop;
              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => onSelectPage?.(page.id)}
                  className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left transition"
                  style={isActivePage
                    ? { background: 'var(--accent-color-transparent)' }
                    : undefined}
                >
                  <PageIcon
                    size={14}
                    className={isActivePage ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)]'}
                  />
                  <span
                    className={`truncate text-[12px] ${isActivePage ? 'font-semibold text-[var(--accent-color)]' : 'font-medium text-[var(--text-secondary)]'}`}
                  >
                    {page.title}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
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
