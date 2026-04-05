import { AnimatePresence, motion } from 'framer-motion';
import { FolderPlus, LayoutTemplate, Sparkles, X } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

export type WorkspaceCreationMode = 'blank' | 'ai' | 'template';

interface CreateWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMode: (mode: WorkspaceCreationMode) => void;
}

const CREATION_OPTIONS: Array<{
  mode: WorkspaceCreationMode;
  title: string;
  description: string;
  badge?: string;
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
    badge: 'Soon',
    icon: Sparkles,
  },
  {
    mode: 'template',
    title: 'From Template',
    description: 'Start from reusable workspace patterns and shortcuts.',
    badge: 'Soon',
    icon: LayoutTemplate,
  },
];

export const CreateWorkspaceModal = ({
  isOpen,
  onClose,
  onSelectMode,
}: CreateWorkspaceModalProps) => (
  <AnimatePresence>
    {isOpen ? (
      <div
        className="fixed inset-0 z-[1000] flex items-center justify-center p-6"
        role="dialog"
        aria-modal="true"
        {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/18 backdrop-blur-sm"
        />

        <LiquidContainer
          as="section"
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
          className="relative w-full max-w-4xl rounded-[2rem] p-6 md:p-7"
          style={{
            background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.84)',
            borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)',
            boxShadow: '0 28px 80px -36px rgba(0,0,0,0.28)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] hover:text-[var(--text-primary)]"
          >
            <X size={16} />
          </button>

          <div className="max-w-2xl">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-secondary)]">
              Create Workspace
            </p>
            <h2 className="mt-2 text-[30px] font-black tracking-[-0.04em] text-[var(--text-primary)]">
              Choose how you want to start.
            </h2>
            <p className="mt-3 text-[14px] leading-7 text-[var(--text-secondary)]">
              Keep the creation flow consistent whether you arrive from Home or from the sidebar.
            </p>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {CREATION_OPTIONS.map((option) => {
              const Icon = option.icon;

              return (
                <LiquidContainer
                  key={option.mode}
                  as="button"
                  isInteractive
                  onClick={() => onSelectMode(option.mode)}
                  className="group rounded-[1.75rem] p-5 text-left"
                  style={{
                    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)',
                    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)',
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-[1rem]"
                      style={{
                        background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)',
                        border: '1px solid rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)',
                      }}
                    >
                      <Icon size={20} className="text-[var(--text-primary)]" />
                    </div>

                    {option.badge ? (
                      <span
                        className="rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em]"
                        style={{
                          color: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))',
                          background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
                        }}
                      >
                        {option.badge}
                      </span>
                    ) : null}
                  </div>

                  <h3 className="mt-5 text-[18px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                    {option.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-6 text-[var(--text-secondary)]">
                    {option.description}
                  </p>
                </LiquidContainer>
              );
            })}
          </div>
        </LiquidContainer>
      </div>
    ) : null}
  </AnimatePresence>
);
