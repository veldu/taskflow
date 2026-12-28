import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FolderPlus, LayoutTemplate, Sparkles } from 'lucide-react';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';
import type { Workspace } from '../../types/workspace';
import { TemplatePicker } from './TemplatePicker';

export type WorkspaceCreationMode = 'blank' | 'ai' | 'template';

export type CreateWorkspaceModalView = 'options' | 'templates';

interface CreateWorkspaceModalProps {
  view: CreateWorkspaceModalView | null;
  onClose: () => void;
  onSelectMode: (mode: WorkspaceCreationMode) => void;
  onShowOptions: () => void;
  onWorkspaceCreated: (workspace: Workspace) => Promise<void>;
}

const modalSurfaceStyles = {
  panel: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.62)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.74)',
  },
  panelStrong: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.84)',
  },
} as const;

const CREATION_OPTIONS: Array<{
  mode: WorkspaceCreationMode;
  title: string;
  description: string;
  icon: typeof FolderPlus;
}> = [
  {
    mode: 'blank',
    title: 'Blank Workspace',
    description: 'Create a clean workspace and open it immediately.',
    icon: FolderPlus,
  },
  {
    mode: 'ai',
    title: 'Create with AI',
    description: 'Describe how you want the workspace to be structured before generating it.',
    icon: Sparkles,
  },
  {
    mode: 'template',
    title: 'From Template',
    description: 'Start from a ready-made structure for a familiar workflow.',
    icon: LayoutTemplate,
  },
];

export const CreateWorkspaceModal = ({
  view,
  onClose,
  onSelectMode,
  onShowOptions,
  onWorkspaceCreated,
}: CreateWorkspaceModalProps) => {
  const isOpen = view !== null;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen ? (
        <div
          className="fixed inset-0 z-[1000] flex items-start justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Create workspace"
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0"
            style={{
              backdropFilter: 'blur(18px) saturate(0.82) brightness(0.9)',
              WebkitBackdropFilter: 'blur(18px) saturate(0.82) brightness(0.9)',
              willChange: 'opacity',
            }}
          />

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={onClose}
            className="absolute inset-0 cursor-pointer"
            style={{
              // La ventana es transparente y el blur no basta: sobre Home se leería el texto de detrás.
              backgroundColor: view === 'templates'
                ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.96)'
                : 'rgba(0, 0, 0, 0.2)',
              backgroundImage:
                'linear-gradient(180deg, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.04), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.01))',
              willChange: 'opacity',
            }}
          />

          <motion.section
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            initial={{ opacity: 0, y: 12, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex w-full max-w-[1024px] flex-col items-center px-6 pt-24 pb-12"
            style={{ willChange: 'transform, opacity' }}
          >
            <div className="w-full max-w-[960px]">
              {view === 'templates' ? (
                <TemplatePicker onBack={onShowOptions} onWorkspaceCreated={onWorkspaceCreated} />
              ) : (
              <>
              <h2 className="px-2 text-[11px] font-bold uppercase tracking-[0.15em] text-[var(--text-secondary)] opacity-100">
                Create Workspace
              </h2>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {CREATION_OPTIONS.map((option) => {
                  const Icon = option.icon;

                  return (
                    <button
                      key={option.mode}
                      type="button"
                      onClick={() => onSelectMode(option.mode)}
                      className="group flex min-h-[160px] w-full flex-col items-start gap-3 rounded-[24px] border p-5 text-left backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]"
                      style={{
                        ...modalSurfaceStyles.panel,
                        boxShadow: '0 28px 56px -28px rgba(15,23,42,0.4), 0 14px 26px -18px rgba(15,23,42,0.22)',
                      }}
                    >
                      <div className="flex w-full items-start justify-between gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] transition-transform duration-300 group-hover:scale-110"
                          style={modalSurfaceStyles.panelStrong}
                        >
                          <Icon size={18} className="text-[var(--text-primary)]" />
                        </div>
                      </div>

                      <div className="min-w-0 mt-1">
                        <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                          {option.title}
                        </h3>
                        <p className="mt-1.5 text-[13px] leading-snug text-[var(--text-secondary)] opacity-100">
                          {option.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
              </>
              )}
            </div>
          </motion.section>
        </div>
      ) : null}
    </AnimatePresence>
  );
};
