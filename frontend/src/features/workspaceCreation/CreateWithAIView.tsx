import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  LoaderCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { LiquidContainer } from '../../components/ui/LiquidContainer';
import { useWorkspaceCreationStore } from '../../store/useWorkspaceCreationStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import type { Workspace } from '../../types/workspace';
import type { WorkspaceCreationProposalPreviewModule } from '../../types/workspaceCreation';

const surfaceStyles = {
  panel: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.52)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.74)',
    boxShadow: '0 12px 36px -24px rgba(15,23,42,0.24)',
  },
  panelStrong: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.84)',
    boxShadow: '0 16px 40px -28px rgba(15,23,42,0.28)',
  },
  chip: {
    background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.14)',
    borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.22)',
    color: 'var(--text-primary)',
  },
  accentButton: {
    background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.82)',
    borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.92)',
    color: 'var(--accent-foreground)',
    boxShadow: '0 16px 28px -20px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.88)',
  },
} as const;

const normalizeLineKey = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const MODULE_TYPE_LABELS: Record<WorkspaceCreationProposalPreviewModule['type'], string> = {
  kanban: 'Board',
  notes: 'Notes',
  checklist: 'Checklist',
  task_list: 'Task List',
  tracker: 'Tracker',
  calendar: 'Calendar',
};

const formatProposalPreviewLines = (module: WorkspaceCreationProposalPreviewModule): string[] => {
  if (module.type === 'kanban') {
    const lines: string[] = [];
    if (module.summary.columns.length) {
      lines.push(`Columns: ${module.summary.columns.join(' • ')}`);
    }
    if (module.summary.starter_tasks.length) {
      lines.push(`Starter tasks: ${module.summary.starter_tasks.join(' • ')}`);
    }
    return lines;
  }

  if (module.type === 'checklist') {
    return module.summary.labels.length
      ? [`First steps: ${module.summary.labels.join(' • ')}`]
      : [];
  }

  if (module.type === 'notes') {
    return module.summary.headings.length
      ? [`Sections: ${module.summary.headings.join(' • ')}`]
      : [];
  }

  if (module.type === 'task_list') {
    const filters = [
      module.summary.filters.completion ? `Completion: ${module.summary.filters.completion}` : '',
      module.summary.filters.date ? `Date: ${module.summary.filters.date}` : '',
    ].filter(Boolean);
    return [
      module.summary.linked_module_name ? `Linked to: ${module.summary.linked_module_name}` : '',
      module.summary.sort ? `Sort: ${module.summary.sort}` : '',
      filters.length ? filters.join(' • ') : '',
    ].filter(Boolean);
  }

  if (module.type === 'calendar') {
    const lines: string[] = [];
    if (module.summary.initial_view) {
      lines.push(`Initial view: ${module.summary.initial_view}`);
    }
    if (module.summary.visible_layers.length) {
      lines.push(`Layers: ${module.summary.visible_layers.join(' • ')}`);
    }
    return lines;
  }

  if (module.type === 'tracker') {
    return module.summary.focusNote ? [module.summary.focusNote] : [];
  }

  return [];
};

interface CreateWithAIViewProps {
  onBack: () => void;
  onWorkspaceCreated: (workspaceId: string) => void;
}

const getInitialFocusWidgetId = (workspace: Workspace | null | undefined): string | null => {
  const widgets = workspace?.widgets ?? [];
  if (!widgets.length) {
    return null;
  }

  return widgets
    .slice()
    .sort((left, right) => {
      const leftArea = (left.layout?.w ?? 0) * (left.layout?.h ?? 0);
      const rightArea = (right.layout?.w ?? 0) * (right.layout?.h ?? 0);
      if (leftArea !== rightArea) {
        return rightArea - leftArea;
      }
      return (right.layout?.zIndex ?? 0) - (left.layout?.zIndex ?? 0);
    })[0]?.id ?? null;
};

const ThinkingPresentation = () => (
  <motion.div
    key="thinking-presentation"
    initial={{ opacity: 0, y: 26, filter: 'blur(14px)' }}
    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
    exit={{ opacity: 0, y: -26, filter: 'blur(14px)' }}
    transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
    className="flex w-full flex-col items-center text-center"
  >
    <div className="mb-5 flex items-center gap-2">
      {[0, 1, 2].map((dotIndex) => (
        <motion.span
          key={dotIndex}
          className="h-2.5 w-2.5 rounded-full bg-[var(--text-primary)]/80"
          animate={{ y: [0, -9, 0], opacity: [0.24, 1, 0.24], scale: [0.88, 1.12, 0.88], filter: ['blur(0px)', 'blur(0.35px)', 'blur(0px)'] }}
          transition={{
            duration: 1.12,
            repeat: Infinity,
            ease: [0.4, 0, 0.2, 1],
            delay: dotIndex * 0.14,
          }}
        />
      ))}
    </div>

    <motion.h1
      className="mt-7 max-w-[820px] font-black leading-[1.05] tracking-[-0.06em] text-[var(--text-primary)]"
      style={{ fontSize: 'clamp(1.9rem, 4vw, 3.35rem)' }}
      animate={{ opacity: [0.48, 1, 0.48], filter: ['blur(3.5px)', 'blur(0px)', 'blur(3.5px)'], scale: [0.994, 1, 0.994] }}
      transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
    >
      Shaping the next version of your workspace...
    </motion.h1>

    <div className="mt-5 flex w-full max-w-[520px] flex-col gap-2">
      {[0, 1, 2].map((lineIndex) => (
        <motion.div
          key={lineIndex}
          className="h-[10px] rounded-full bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.34)]"
          animate={{ opacity: [0.16, 0.42, 0.16], scaleX: [0.978, 1, 0.978], filter: ['blur(0.75px)', 'blur(0px)', 'blur(0.75px)'] }}
          transition={{
            duration: 1.55,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: lineIndex * 0.16,
          }}
          style={{
            width: lineIndex === 1 ? '88%' : lineIndex === 2 ? '72%' : '100%',
            transformOrigin: 'center',
          }}
        />
      ))}
    </div>
  </motion.div>
);

export const CreateWithAIView = ({
  onBack,
  onWorkspaceCreated,
}: CreateWithAIViewProps) => {
  const uiBuildConfirmationMessage = 'Create the workspace now.';
  const [draftMessage, setDraftMessage] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const session = useWorkspaceCreationStore((state) => state.session);
  const isLoadingSession = useWorkspaceCreationStore((state) => state.isLoadingSession);
  const isSendingMessage = useWorkspaceCreationStore((state) => state.isSendingMessage);
  const isBuildingWorkspace = useWorkspaceCreationStore((state) => state.isBuildingWorkspace);
  const error = useWorkspaceCreationStore((state) => state.error);
  const ensureSession = useWorkspaceCreationStore((state) => state.ensureSession);
  const sendMessage = useWorkspaceCreationStore((state) => state.sendMessage);
  const discardSession = useWorkspaceCreationStore((state) => state.discardSession);
  const buildWorkspace = useWorkspaceCreationStore((state) => state.buildWorkspace);
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);

  useEffect(() => {
    void ensureSession();
  }, [ensureSession]);

  useEffect(() => {
    if (!isLoadingSession && !isSendingMessage && !isBuildingWorkspace) {
      inputRef.current?.focus();
    }
  }, [isBuildingWorkspace, isLoadingSession, isSendingMessage, session?.id, session?.presentation.headline]);

  useEffect(() => {
    if (draftMessage === '' && inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  }, [draftMessage]);

  const visibleContextLines = useMemo(() => {
    const chips = session?.context_chips ?? [];
    const lines: string[] = [];
    const seen = new Set<string>();

    for (const chip of chips) {
      const line = `${chip.label}: ${chip.value}`.trim();
      const valueKey = normalizeLineKey(chip.value);
      if (!line || !valueKey || seen.has(valueKey)) {
        continue;
      }
      seen.add(valueKey);
      lines.push(line);
      if (lines.length >= 6) {
        break;
      }
    }

    return lines;
  }, [session?.context_chips]);
  const proposalPreviewModules = session?.presentation.mode === 'proposal'
    ? (session.proposal_preview?.modules ?? [])
    : [];

  const completeWorkspaceBuild = async (confirmationMessage?: string) => {
    const result = await buildWorkspace(confirmationMessage);
    if (result?.status === 'completed' && result.workspace?.id) {
      const focusWidgetId = getInitialFocusWidgetId(result.workspace);
      if (focusWidgetId) {
        setViewportTargetWidgetId(focusWidgetId);
      }
      onWorkspaceCreated(result.workspace.id);
    }
  };

  const handleTextareaChange = (value: string) => {
    setDraftMessage(value);
    if (!inputRef.current) {
      return;
    }

    inputRef.current.style.height = 'auto';
    inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 72)}px`;
  };

  const handleSendMessage = async () => {
    const content = draftMessage.trim();
    if (!content || isSendingMessage || isBuildingWorkspace) {
      return;
    }

    setDraftMessage('');
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }

    const response = await sendMessage(content);
    if (!response) {
      setDraftMessage(content);
      return;
    }

    if (response.next_action === 'start_build') {
      await completeWorkspaceBuild();
    }
  };

  const handleCreateWorkspace = async () => {
    if (!session?.can_build || isSendingMessage || isBuildingWorkspace) {
      return;
    }

    await completeWorkspaceBuild(uiBuildConfirmationMessage);
  };

  const buildStatusMessage = isSendingMessage
    ? 'TaskFlow is shaping the next version of the workspace.'
    : isBuildingWorkspace
      ? 'TaskFlow is materializing the workspace structure now.'
      : session?.can_build
        ? 'The structure is ready. Create it now or refine it through the spotlight.'
        : 'Write naturally. TaskFlow will capture the signal and shape the workspace around it.';
  const isSendDisabled = !draftMessage.trim() || isLoadingSession || isSendingMessage || isBuildingWorkspace;

  if (isBuildingWorkspace || session?.status === 'building') {
    return (
      <div className="pointer-events-auto h-full overflow-hidden px-4 pb-4 pt-[68px] md:px-6 md:pb-6 md:pt-[76px] lg:px-8 lg:pt-[84px]">
        <div className="mx-auto flex h-full w-full max-w-[960px] items-center justify-center">
          <LiquidContainer
            className="w-full max-w-[620px] rounded-[32px] border px-8 py-10"
            contentClassName="flex flex-col items-center gap-5 text-center"
            style={surfaceStyles.panel}
          >
            <div
              className="flex h-16 w-16 items-center justify-center rounded-[20px] border"
              style={surfaceStyles.panelStrong}
            >
              <LoaderCircle className="animate-spin text-[var(--text-primary)]" size={26} />
            </div>
            <div>
              <h2 className="text-[28px] font-black tracking-[-0.05em] text-[var(--text-primary)]">
                Building your workspace
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                The plan is frozen. TaskFlow is creating the structure, seeding the initial surfaces and opening the workspace.
              </p>
            </div>
          </LiquidContainer>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto h-full overflow-hidden px-4 pb-4 pt-[68px] md:px-6 md:pb-6 md:pt-[76px] lg:px-8 lg:pt-[84px]">
      <div className="relative mx-auto flex h-full w-full max-w-[1120px] rounded-[36px] px-1">
        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[36px]">
          <header className="z-10 flex shrink-0 items-center justify-between gap-3 px-3 pb-4 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold text-[var(--text-secondary)] transition-all hover:text-[var(--text-primary)]"
                style={surfaceStyles.panel}
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <button
                type="button"
                onClick={() => void discardSession()}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold text-[var(--text-secondary)] transition-all hover:text-[var(--text-primary)]"
                style={surfaceStyles.panel}
              >
                <RotateCcw size={14} />
                Start over
              </button>
            </div>
          </header>

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-2">
            <div className="relative z-0 flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto px-1">
                <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center pt-6">
                  <div className="min-h-[88px] w-full">
                    <AnimatePresence initial={false}>
                      {visibleContextLines.length ? (
                        <motion.div
                          key={`context-lines-${session?.updated_at ?? 'empty'}`}
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          className="flex flex-col items-center gap-1 text-center"
                        >
                          {visibleContextLines.map((line, index) => (
                            <p
                              key={`${line}-${index}`}
                              className="text-[12px] leading-relaxed text-[var(--text-secondary)]"
                            >
                              {line}
                            </p>
                          ))}
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>

                  <div className="mt-6 flex w-full flex-col items-center pb-16">
                    {isLoadingSession && !session ? (
                      <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex items-center gap-3 rounded-full border px-5 py-3 text-[13px] font-medium text-[var(--text-secondary)]"
                        style={surfaceStyles.panel}
                      >
                        <LoaderCircle className="animate-spin" size={14} />
                        Opening the workspace design session...
                      </motion.div>
                    ) : (
                      <AnimatePresence mode="wait">
                        {isSendingMessage ? (
                          <ThinkingPresentation />
                        ) : (
                          <motion.div
                            key={`${session?.presentation.mode ?? 'question'}-${session?.presentation.headline ?? 'loading'}`}
                            initial={{ opacity: 0, y: 26, filter: 'blur(18px)' }}
                            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                            exit={{ opacity: 0, y: -26, filter: 'blur(18px)' }}
                            transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
                            className="flex w-full flex-col items-center text-center"
                          >
                            {session?.presentation.mode === 'proposal' ? (
                              <div
                                className="mb-5 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold"
                                style={surfaceStyles.chip}
                              >
                                <Sparkles size={14} />
                                Proposal ready
                              </div>
                            ) : null}

                            <h1
                              className="max-w-[760px] font-black leading-[1.08] tracking-[-0.05em] text-[var(--text-primary)]"
                              style={{ fontSize: 'clamp(1.45rem, 2.6vw, 2.2rem)' }}
                            >
                              {session?.presentation.headline ?? 'What kind of work are we organizing in this workspace?'}
                            </h1>

                            {session?.presentation.supporting_lines?.length ? (
                              <div className="mt-5 flex max-w-[760px] flex-col gap-3">
                                {session.presentation.supporting_lines.map((line, index) => (
                                  <p
                                    key={`${line}-${index}`}
                                    className="text-[15px] leading-[1.65] text-[var(--text-secondary)]"
                                  >
                                    {line}
                                  </p>
                                ))}
                              </div>
                            ) : null}

                            {proposalPreviewModules.length ? (
                              <div className="mt-8 grid w-full max-w-[960px] gap-3 text-left md:grid-cols-2">
                                {proposalPreviewModules.map((module) => {
                                  const previewLines = formatProposalPreviewLines(module);

                                  return (
                                    <div
                                      key={`${module.type}-${module.name}`}
                                      className="rounded-[24px] border p-4"
                                      style={surfaceStyles.panel}
                                    >
                                      <div className="flex items-center justify-between gap-3">
                                        <div>
                                          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                                            {MODULE_TYPE_LABELS[module.type]}
                                          </p>
                                          <h2 className="mt-1 text-[16px] font-semibold text-[var(--text-primary)]">
                                            {module.name}
                                          </h2>
                                        </div>
                                      </div>

                                      {module.purpose ? (
                                        <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                                          {module.purpose}
                                        </p>
                                      ) : null}

                                      {previewLines.length ? (
                                        <div className="mt-3 flex flex-col gap-2">
                                          {previewLines.map((line, index) => (
                                            <p
                                              key={`${module.name}-${index}`}
                                              className="text-[12px] leading-relaxed text-[var(--text-secondary)]"
                                            >
                                              {line}
                                            </p>
                                          ))}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    )}
                  </div>
                </div>
              </div>

              <div className="relative z-20 flex w-full shrink-0 flex-col items-center pt-4">
                {error ? (
                  <div
                    className="mb-4 w-full max-w-2xl rounded-[20px] border px-4 py-3 text-[13px] font-medium text-[var(--text-primary)]"
                    style={surfaceStyles.panel}
                  >
                    {error}
                  </div>
                ) : null}

                <div className="flex w-full max-w-2xl items-end gap-3">
                  {/** Keep the spotlight visually aligned with the main app command bar. */}
                  <LiquidContainer
                    className="flex min-h-[44px] h-auto w-full flex-shrink-0 rounded-[22px] shadow-lg"
                    contentClassName="flex h-full w-full items-center gap-3 px-5 py-[12px]"
                    style={surfaceStyles.panel}
                  >
                    {isSendingMessage ? (
                      <div className="flex items-center justify-center text-[var(--text-secondary)]">
                        <LoaderCircle size={14} strokeWidth={2.4} className="animate-spin" />
                      </div>
                    ) : null}

                    <textarea
                      ref={inputRef}
                      rows={1}
                      value={draftMessage}
                      onChange={(event) => handleTextareaChange(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          void handleSendMessage();
                        }
                      }}
                      placeholder="Describe the work, answer the prompt, or refine the proposal..."
                      className="w-full resize-none overflow-y-auto border-none bg-transparent text-[14px] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] focus:ring-0"
                      disabled={isLoadingSession || isSendingMessage || isBuildingWorkspace}
                      style={{ height: '20px', lineHeight: '20px' }}
                    />
                  </LiquidContainer>

                  <LiquidContainer
                    as="button"
                    onClick={isSendDisabled ? undefined : () => void handleSendMessage()}
                    isInteractive={!isSendDisabled}
                    aria-disabled={isSendDisabled}
                    aria-label="Send message"
                    className={`flex h-[44px] w-[44px] flex-shrink-0 items-center justify-center rounded-[22px] text-[var(--text-primary)] shadow-lg ${isSendDisabled ? 'pointer-events-none opacity-55' : ''}`}
                    style={surfaceStyles.panel}
                  >
                    <ArrowUp size={18} strokeWidth={2.5} className="group-hover:translate-y-[-2px] transition-transform duration-300" />
                  </LiquidContainer>
                </div>

                <div className="mt-4 flex min-h-[48px] w-full max-w-2xl flex-col items-center justify-center gap-3 text-center">
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {buildStatusMessage}
                  </p>

                  <AnimatePresence initial={false}>
                    {session?.can_build ? (
                      <motion.button
                        key="build-workspace"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 8 }}
                        type="button"
                        onClick={() => void handleCreateWorkspace()}
                        disabled={isLoadingSession || isSendingMessage || isBuildingWorkspace}
                        className="inline-flex items-center justify-center gap-2 rounded-full border px-5 py-3 text-[13px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-55"
                        style={surfaceStyles.accentButton}
                      >
                        <Sparkles size={14} />
                        Create Workspace
                      </motion.button>
                    ) : null}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
