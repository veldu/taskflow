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
  Settings,
} from 'lucide-react';
import type { Workspace } from '../../types/workspace';

interface HomeViewProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  recentWorkspaceIds: string[];
  homeSourceWorkspaceName: string | null;
  onOpenWorkspace: (workspaceId: string) => void;
  onCreateBlankWorkspace: () => void;
  onCreateWithAI: () => void;
  onCreateFromTemplate: () => void;
  onOpenSettings: () => void;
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
  onOpenSettings,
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
      className="pointer-events-auto min-h-full px-5 pb-8 pt-16 md:px-8 md:pt-20 lg:px-12 lg:pt-24"
      style={{ background: 'transparent' }}
    >
      <div
        className="mx-auto flex min-h-[calc(100vh-6rem)] w-full max-w-[1060px] flex-col"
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
                background: 'var(--surface-1)',
                borderColor: 'var(--surface-border)',
                boxShadow: '0 4px 12px -8px rgba(15,23,42,0.1)',
              }}
            >
              <ArrowLeft size={14} />
              Back to {homeSourceWorkspaceName}
            </button>
          )}
        </header>

        {/* Main Content Grid */}
        {/* Cambiado a lg:grid-cols-2 para que no se apriete en ventanas medianas */}
        <div className="mt-10 grid flex-1 grid-cols-1 items-start gap-10 lg:mt-12 lg:grid-cols-[1.1fr_1fr] lg:gap-14 xl:gap-20">

          {/* Left Column: Create */}
          <section className="flex flex-col gap-4">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-secondary)] pl-1">
              Create Workspace
            </h2>
            <div className="flex flex-col gap-3 md:gap-4">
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

          {/* Right Column: Recent */}
          {/* Controlamos la altura máxima aquí para no romper la armonía con la izquierda */}
          <section className="flex flex-col gap-4 h-full max-h-[500px] lg:max-h-[600px]">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-secondary)] pl-1">
              Recent Workspaces
            </h2>

            <div
              className="flex h-11 w-full items-center gap-3 rounded-2xl border px-4 transition-colors focus-within:border-[var(--text-secondary)]"
              style={{
                background: 'var(--surface-1)',
                borderColor: 'var(--surface-border)',
              }}
            >
              <Search size={16} className="text-[var(--text-secondary)] shrink-0" />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search workspaces..."
                className="w-full bg-transparent text-[14px] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)/60]"
              />
            </div>

            <div className="flex-1 overflow-y-auto pr-2 pb-4 space-y-2 settings-scrollbar">
              {orderedWorkspaces.length === 0 ? (
                <div
                  className="rounded-[18px] border px-5 py-6 text-center text-[14px] font-medium text-[var(--text-secondary)]"
                  style={{
                    background: 'var(--surface-1)',
                    borderColor: 'var(--surface-border)',
                  }}
                >
                  {normalizedQuery ? 'No workspaces match that search.' : 'No workspaces yet.'}
                </div>
              ) : (
                orderedWorkspaces.map((workspace) => (
                  <WorkspacePill
                    key={workspace.id}
                    workspace={workspace}
                    isRecent={recentOrder.has(workspace.id)}
                    onOpen={() => onOpenWorkspace(workspace.id)}
                  />
                ))
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <footer className="mt-8 pt-6">
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold text-[var(--text-secondary)] transition-all hover:text-[var(--text-primary)] hover:scale-[1.02]"
            style={{
              background: 'var(--surface-1)',
              borderColor: 'var(--surface-border)',
              boxShadow: '0 4px 12px -8px rgba(15,23,42,0.1)',
            }}
          >
            <Settings size={15} />
            Settings
          </button>
        </footer>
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
    className="group flex w-full items-center gap-4 rounded-[20px] border px-5 py-4 text-left transition-all duration-200 hover:-translate-y-[2px] md:py-5"
    style={{
      background: 'var(--surface-1)',
      borderColor: 'var(--surface-border)',
      boxShadow: '0 8px 20px -12px rgba(15,23,42,0.08)',
    }}
  >
    <div
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] transition-transform group-hover:scale-105"
      style={{ background: 'var(--surface-3)' }}
    >
      <Icon size={20} className="text-[var(--text-primary)]" />
    </div>
    <div className="min-w-0">
      <div className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
        {label}
      </div>
      <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-secondary)] line-clamp-2">
        {description}
      </p>
    </div>
  </button>
);

const WorkspacePill = ({
  workspace,
  isRecent,
  onOpen,
}: {
  workspace: Workspace;
  isRecent: boolean;
  onOpen: () => void;
}) => (
  <button
    type="button"
    onClick={onOpen}
    className="group flex w-full items-center justify-between gap-3 rounded-[16px] border px-4 py-3 text-left transition-all duration-200 hover:bg-[var(--surface-2)]"
    style={{
      background: 'var(--surface-1)',
      borderColor: 'var(--surface-border)',
    }}
  >
    <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
      {workspace.name}
    </span>

    <div className="flex shrink-0 items-center gap-2">
      {workspace.is_pinned && <PillBadge label="Pinned" icon={Pin} />}
      {isRecent && <PillBadge label="Recent" />}
      <ArrowUpRight size={14} className="text-[var(--text-secondary)] opacity-0 transition-opacity group-hover:opacity-100" />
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
    style={{ background: 'var(--surface-3)' }}
  >
    {Icon && <Icon size={9} />}
    {label}
  </span>
);