import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, RotateCcw, SendHorizontal } from 'lucide-react';
import { useWorkspaceCreationStore } from '../../store/useWorkspaceCreationStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import type { WorkspaceCreationMessage } from '../../types/workspaceCreation';
import type { Workspace } from '../../types/workspace';

const surfaceStyles = {
  panel: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.62)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.74)',
    boxShadow: '0 10px 28px -18px rgba(15,23,42,0.18)',
  },
  panelStrong: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.84)',
  },
  accentButton: {
    background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.78)',
    borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.92)',
    color: 'var(--accent-foreground)',
    boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.42)',
  },
} as const;

interface CreateWithAIViewProps {
  onBack: () => void;
  onWorkspaceCreated: (workspaceId: string) => void;
}

const messageWidthClassByRole: Record<WorkspaceCreationMessage['role'], string> = {
  system: 'max-w-[720px]',
  assistant: 'max-w-[720px]',
  user: 'max-w-[620px]',
};

const getMessageAuthorLabel = (role: WorkspaceCreationMessage['role']) =>
  role === 'user' ? 'You' : 'TaskFlow AI';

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

export const CreateWithAIView = ({
  onBack,
  onWorkspaceCreated,
}: CreateWithAIViewProps) => {
  const uiBuildConfirmationMessage = 'Create the workspace now.';
  const [draftMessage, setDraftMessage] = useState('');
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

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

  const userMessageCount = useMemo(
    () => session?.messages.filter((message) => message.role === 'user').length ?? 0,
    [session?.messages],
  );

  const renderedMessages = useMemo(() => {
    const messages = [...(session?.messages ?? [])];
    if (pendingMessage) {
      messages.push({
        id: 'pending-user-message',
        role: 'user',
        content: pendingMessage,
      });
    }
    return messages;
  }, [pendingMessage, session?.messages]);

  useEffect(() => {
    const chatViewport = chatScrollRef.current;
    if (!chatViewport) {
      return;
    }

    chatViewport.scrollTo({
      top: chatViewport.scrollHeight,
      behavior: 'smooth',
    });
  }, [isLoadingSession, isSendingMessage, pendingMessage, renderedMessages.length]);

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

  const handleSendMessage = async () => {
    const content = draftMessage.trim();
    if (!content || isSendingMessage) {
      return;
    }

    setPendingMessage(content);
    setDraftMessage('');
    const response = await sendMessage(content);
    if (!response) {
      setDraftMessage(content);
      setPendingMessage(null);
      return;
    }

    if (response.next_action === 'start_build') {
      await completeWorkspaceBuild();
    }
    setPendingMessage(null);
  };

  const handleCreateWorkspace = async () => {
    if (!session?.can_build || isSendingMessage || isBuildingWorkspace) {
      return;
    }

    await completeWorkspaceBuild(uiBuildConfirmationMessage);
  };

  const buildStatusMessage = userMessageCount === 0 && isSendingMessage
    ? 'Preparing the local model for the first AI exchange...'
    : isSendingMessage
      ? 'Thinking through the workspace plan...'
      : 'Building your workspace from the agreed plan...';

  const showThinkingBubble = isSendingMessage && !!session;

  if (isBuildingWorkspace || session?.status === 'building') {
    return (
      <div className="pointer-events-auto h-full overflow-hidden px-4 pb-4 pt-[68px] md:px-6 md:pb-6 md:pt-[76px] lg:px-8 lg:pt-[84px]">
        <div className="mx-auto flex h-full w-full max-w-[960px] items-center justify-center">
          <div
            className="flex w-full max-w-[620px] flex-col items-center gap-5 rounded-[28px] border px-8 py-10 text-center"
            style={surfaceStyles.panel}
          >
            <div
              className="flex h-14 w-14 items-center justify-center rounded-[18px] border"
              style={surfaceStyles.panelStrong}
            >
              <LoaderCircle className="animate-spin text-[var(--text-primary)]" size={24} />
            </div>
            <div>
              <h2 className="text-[26px] font-black tracking-[-0.04em] text-[var(--text-primary)]">
                Building your workspace
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                The plan is locked. TaskFlow is now creating the structure, configuring the modules and seeding the initial content.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto h-full overflow-hidden px-4 pb-4 pt-[68px] md:px-6 md:pb-6 md:pt-[76px] lg:px-8 lg:pt-[84px]">
      <div className="mx-auto flex h-full w-full max-w-[1080px] flex-col gap-5 overflow-hidden">
        <header className="shrink-0 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-3">
              <h1
                className="font-black leading-none tracking-[-0.06em] text-[var(--text-primary)]"
                style={{ fontSize: 'clamp(2.2rem, 3.5vw, 3.2rem)' }}
              >
                Create With AI
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold text-[var(--text-secondary)] transition-all hover:text-[var(--text-primary)] hover:scale-[1.02]"
              style={surfaceStyles.panel}
            >
              <ArrowLeft size={14} />
              Back
            </button>
            <button
              type="button"
              onClick={() => void discardSession()}
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold text-[var(--text-secondary)] transition-all hover:text-[var(--text-primary)] hover:scale-[1.02]"
              style={surfaceStyles.panel}
            >
              <RotateCcw size={14} />
              Start Over
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] border px-4 py-5 md:px-6"
            style={surfaceStyles.panel}
          >
            <div
              ref={chatScrollRef}
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1"
            >
              {isLoadingSession && !session ? (
                <div className="flex items-center gap-3 rounded-[22px] border px-4 py-4 text-[14px] text-[var(--text-secondary)]" style={surfaceStyles.panelStrong}>
                  <LoaderCircle className="animate-spin" size={16} />
                  Opening the AI setup session...
                </div>
              ) : null}

              {renderedMessages.map((message) => {
                const isUser = message.role === 'user';
                return (
                  <div
                    key={message.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <article
                      className={`${messageWidthClassByRole[message.role]} rounded-[24px] border px-4 py-3 md:px-5 md:py-4`}
                      style={message.role === 'user' ? surfaceStyles.panelStrong : surfaceStyles.panel}
                    >
                      <div className="mb-1 text-[10px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                        {getMessageAuthorLabel(message.role)}
                      </div>
                      <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                        {message.content}
                      </p>
                    </article>
                  </div>
                );
              })}

              {showThinkingBubble ? (
                <div className="flex justify-start">
                  <article
                    className="max-w-[380px] rounded-[24px] border px-4 py-3 md:px-5 md:py-4"
                    style={surfaceStyles.panel}
                  >
                    <div className="mb-2 text-[10px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                      TaskFlow AI
                    </div>
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-secondary)]">
                      <span>Thinking</span>
                      <span className="flex items-center gap-1">
                        {[0, 1, 2].map((dotIndex) => (
                          <span
                            key={dotIndex}
                            className="h-2 w-2 rounded-full bg-[var(--text-secondary)] animate-pulse"
                            style={{
                              animationDelay: `${dotIndex * 180}ms`,
                              animationDuration: '1.1s',
                            }}
                          />
                        ))}
                      </span>
                    </div>
                  </article>
                </div>
              ) : null}

              {!isLoadingSession && !session?.messages.length ? (
                <div className="rounded-[22px] border px-4 py-4 text-[14px] text-[var(--text-secondary)]" style={surfaceStyles.panelStrong}>
                  The conversation is still loading.
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-4 shrink-0 flex flex-col gap-3">
            {error ? (
              <div
                className="rounded-[18px] border px-4 py-3 text-[13px] font-medium text-[var(--text-primary)]"
                style={surfaceStyles.panel}
              >
                {error}
              </div>
            ) : null}

            <div
              className="rounded-[28px] border px-4 py-4 md:px-5"
              style={surfaceStyles.panelStrong}
            >
              <div className="flex flex-col gap-3">
                <textarea
                  value={draftMessage}
                  onChange={(event) => setDraftMessage(event.target.value)}
                  placeholder="Describe the workspace you need, the kind of work you manage, or answer the latest question..."
                  className="min-h-[92px] max-h-[160px] w-full resize-none bg-transparent text-[14px] leading-relaxed text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                  disabled={isLoadingSession || isSendingMessage || isBuildingWorkspace}
                />

                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {isSendingMessage || isBuildingWorkspace
                      ? buildStatusMessage
                      : session?.can_build
                        ? 'The plan is ready. Create the workspace now or ask for changes in chat.'
                        : 'The AI will keep asking until the first workspace version is clear enough to build.'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    {session?.can_build ? (
                      <button
                        type="button"
                        onClick={() => void handleCreateWorkspace()}
                        disabled={isLoadingSession || isSendingMessage || isBuildingWorkspace}
                        className="inline-flex items-center justify-center rounded-full border px-4 py-2 text-[13px] font-semibold transition-all hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-55"
                        style={surfaceStyles.accentButton}
                      >
                        Create Workspace
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => void handleSendMessage()}
                      disabled={!draftMessage.trim() || isLoadingSession || isSendingMessage || isBuildingWorkspace}
                      className="inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] transition-all disabled:cursor-not-allowed disabled:opacity-55"
                      style={surfaceStyles.panel}
                    >
                      {isSendingMessage ? <LoaderCircle className="animate-spin" size={14} /> : <SendHorizontal size={14} />}
                      Send
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
