import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  FolderPlus,
  House,
  LayoutTemplate,
  MessageSquareText,
  Pin,
  Search,
} from 'lucide-react';
import type { Workspace } from '../../types/workspace';

const homeSurfaceStyles = {
  panel: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.62)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.74)',
    boxShadow: '0 10px 28px -18px rgba(15,23,42,0.18)',
  },
  panelStrong: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.84)',
  },
  badge: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)',
    border: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)',
  },
} as const;

const workspaceModifiedDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
});

const formatWorkspaceModifiedAt = (value: string) => {
  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return 'No date';
  }

  return workspaceModifiedDateFormatter.format(parsedDate);
};

interface HomeViewProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  recentWorkspaceIds: string[];
  homeSourceWorkspaceName: string | null;
  onOpenWorkspace: (workspaceId: string) => void;
  onCreateBlankWorkspace: () => void;
  onCreateWithAI: () => void;
  onCreateFromTemplate: () => void;
  onBackToWorkspace: (() => void) | null;
}

export const HomeView = ({
  workspaces,
  activeWorkspaceId,
  recentWorkspaceIds,
  homeSourceWorkspaceName,
  onOpenWorkspace,
  onCreateBlankWorkspace,
  onCreateWithAI,
  onCreateFromTemplate,
  onBackToWorkspace,
}: HomeViewProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const recentOrder = useMemo(
    () => new Map(recentWorkspaceIds.map((workspaceId, index) => [workspaceId, index])),
    [recentWorkspaceIds],
  );

  const orderedWorkspaces = useMemo(() => {
    const filtered = normalizedQuery
      ? workspaces.filter((workspace) => workspace.name.toLowerCase().includes(normalizedQuery))
      : workspaces;

    return [...filtered].sort((left, right) => {
      if (left.is_pinned !== right.is_pinned) return left.is_pinned ? -1 : 1;

      const leftRecent = recentOrder.get(left.id);
      const rightRecent = recentOrder.get(right.id);

      if (leftRecent !== undefined && rightRecent !== undefined) return leftRecent - rightRecent;
      if (leftRecent !== undefined) return -1;
      if (rightRecent !== undefined) return 1;
      if (activeWorkspaceId === left.id) return -1;
      if (activeWorkspaceId === right.id) return 1;

      return left.name.localeCompare(right.name);
    });
  }, [activeWorkspaceId, normalizedQuery, recentOrder, workspaces]);

  return (
    <div
      className="pointer-events-auto box-border h-full overflow-hidden px-5 pb-8 pt-16 md:px-8 md:pt-20 lg:px-12 lg:pt-24"
      style={{ background: 'transparent' }}
    >
      <div
        className="mx-auto flex h-full w-full max-w-[1060px] flex-col overflow-hidden"
        style={{ background: 'transparent' }}
      >
        {/* Header Section */}
        <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <h1
              className="font-black leading-none tracking-[-0.06em] text-[var(--text-primary)]"
              style={{ fontSize: 'clamp(2.2rem, 3.5vw, 3.2rem)' }}
            >
              TaskFlow
            </h1>
            <span className="mb-[4px] inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              <House size={14} />
              Home
            </span>
          </div>

          {onBackToWorkspace && homeSourceWorkspaceName && (
            <button
              type="button"
              onClick={onBackToWorkspace}
              className="inline-flex w-fit items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold text-[var(--text-secondary)] transition-all hover:text-[var(--text-primary)] hover:scale-[1.02]"
              style={{
                ...homeSurfaceStyles.panel,
              }}
            >
              <ArrowLeft size={14} />
              Back to {homeSourceWorkspaceName}
            </button>
          )}
        </header>

        {/* Content Section (Stacked Vertically) */}
        <div className="mt-10 flex min-h-0 flex-1 flex-col gap-12 overflow-hidden lg:mt-12">

          {/* Top Row: Create Workspaces */}
          <section className="flex flex-col gap-4">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-secondary)] pl-1">
              Create Workspace
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5 lg:gap-6">
              <LauncherActionCard
                icon={FolderPlus}
                label="Blank Space"
                description="Start with a clean workspace and build everything from scratch."
                onClick={onCreateBlankWorkspace}
              />
              <LauncherActionCard
                icon={MessageSquareText}
                label="Create With AI"
                description="Describe what you need and shape the workspace through conversation."
                onClick={onCreateWithAI}
              />
              <LauncherActionCard
                icon={LayoutTemplate}
                label="From Template"
                description="Begin from a reusable structure designed for a familiar workflow."
                onClick={onCreateFromTemplate}
              />
            </div>
          </section>

          {/* Bottom Row: Recent Workspaces */}
          <section className="flex flex-col gap-5 flex-1 min-h-0">
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <h2 className="mr-auto text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-secondary)] pl-1">
                Recent Workspaces
              </h2>

              <div
                className="flex h-9 w-full md:max-w-[320px] items-center gap-3 rounded-full border px-4 transition-colors focus-within:border-[var(--text-secondary)]"
                style={{
                  ...homeSurfaceStyles.panel,
                }}
              >
                <Search size={15} className="text-[var(--text-secondary)] shrink-0" />
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search workspaces..."
                  className="w-full bg-transparent text-[13px] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)/60]"
                />
              </div>
            </div>

            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto pb-4 pr-1">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {orderedWorkspaces.length === 0 ? (
                  <div
                    className="col-span-full flex flex-col items-center gap-4 rounded-[18px] border px-5 py-8 text-center text-[14px] font-medium text-[var(--text-secondary)]"
                    style={{
                      ...homeSurfaceStyles.panel,
                    }}
                  >
                    {normalizedQuery ? 'No workspaces match that search.' : (
                      <>
                        <p>New here? Open a template to see how boards, notes and tasks work together.</p>
                        <button
                          type="button"
                          onClick={onCreateFromTemplate}
                          className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] transition-transform hover:scale-[1.02]"
                          style={homeSurfaceStyles.panelStrong}
                        >
                          <LayoutTemplate size={14} />
                          Browse templates
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  orderedWorkspaces.map((workspace) => (
                    <WorkspacePill
                      key={workspace.id}
                      workspace={workspace}
                      onOpen={() => onOpenWorkspace(workspace.id)}
                    />
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

/* --- Componentes Secundarios --- */

const LauncherActionCard = ({
  icon: Icon,
  label,
  description,
  onClick,
}: {
  icon: typeof FolderPlus;
  label: string;
  description: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="group flex w-full flex-col items-start gap-4 rounded-[20px] border p-5 text-left transition-all duration-200 hover:-translate-y-[3px] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]"
    style={{
      ...homeSurfaceStyles.panel,
    }}
  >
    <div className="flex w-full items-start justify-between gap-3">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] transition-transform group-hover:scale-105"
        style={homeSurfaceStyles.panelStrong}
      >
        <Icon size={20} className="text-[var(--text-primary)]" />
      </div>
    </div>
    <div className="min-w-0 mt-1">
      <div className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
        {label}
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)] line-clamp-3">
        {description}
      </p>
    </div>
  </button>
);

const WorkspacePill = ({
  workspace,
  onOpen,
}: {
  workspace: Workspace;
  onOpen: () => void;
}) => (
  <button
    type="button"
    onClick={onOpen}
    className="group flex w-full items-center justify-between gap-3 rounded-full border px-5 py-2 text-left transition-all duration-200 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]"
    style={{
      ...homeSurfaceStyles.panel,
    }}
  >
    <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
      {workspace.name}
    </span>

    <div className="flex shrink-0 items-center gap-2">
      {workspace.is_pinned && <PillBadge label="Pinned" icon={Pin} />}
      <ArrowUpRight size={14} className="text-[var(--text-secondary)] opacity-0 transition-opacity group-hover:opacity-100" />
      <span className="text-[11px] font-medium text-[var(--text-secondary)]">
        {formatWorkspaceModifiedAt(workspace.updated_at)}
      </span>
    </div>
  </button>
);

const PillBadge = ({
  label,
  icon: Icon,
}: {
  label: string;
  icon?: typeof Pin;
}) => (
  <span
    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-[var(--text-primary)]"
    style={homeSurfaceStyles.badge}
  >
    {Icon && <Icon size={9} />}
    {label}
  </span>
);
