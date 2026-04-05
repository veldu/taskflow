import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, LoaderCircle, RotateCcw, SendHorizontal, Sparkles } from 'lucide-react';
import { useWorkspaceCreationStore } from '../../store/useWorkspaceCreationStore';
import type { WorkspaceCreationMessage } from '../../types/workspaceCreation';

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

const userRequestedBuild = (value: string) => {
  const lowered = value.trim().toLowerCase();
  return [
    'start',
    'build',
    'go ahead',
    'create it',
    'continue',
    'empieza',
    'construye',
    'dale',
    'crealo',
    'créalo',
  ].some((candidate) => lowered.includes(candidate));
};

export const CreateWithAIView = ({
  onBack,
  onWorkspaceCreated,
}: CreateWithAIViewProps) => {
  const [draftMessage, setDraftMessage] = useState('');
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);

  const session = useWorkspaceCreationStore((state) => state.session);
  const isLoadingSession = useWorkspaceCreationStore((state) => state.isLoadingSession);
  const isSendingMessage = useWorkspaceCreationStore((state) => state.isSendingMessage);
  const isBuildingWorkspace = useWorkspaceCreationStore((state) => state.isBuildingWorkspace);
  const error = useWorkspaceCreationStore((state) => state.error);
  const ensureSession = useWorkspaceCreationStore((state) => state.ensureSession);
  const sendMessage = useWorkspaceCreationStore((state) => state.sendMessage);
  const discardSession = useWorkspaceCreationStore((state) => state.discardSession);
  const buildWorkspace = useWorkspaceCreationStore((state) => state.buildWorkspace);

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

  const handleSendMessage = async () => {
    const content = draftMessage.trim();
    if (!content || isSendingMessage) {
      return;
    }

    if (session?.can_build && userRequestedBuild(content)) {
      setDraftMessage('');
      const result = await buildWorkspace();
      if (result?.status === 'completed' && result.workspace?.id) {
        onWorkspaceCreated(result.workspace.id);
      }
      return;
    }

    setPendingMessage(content);
    setDraftMessage('');
    const updatedSession = await sendMessage(content);
    if (!updatedSession) {
      setDraftMessage(content);
    }
    setPendingMessage(null);
  };

  const buildStatusMessage = userMessageCount === 0 && isSendingMessage
    ? 'Preparing the local model for the first AI exchange...'
    : isSendingMessage
      ? 'Thinking through the workspace plan...'
      : 'Building your workspace from the agreed plan...';

  if (isBuildingWorkspace || session?.status === 'building') {
    return (
      <div className="pointer-events-auto min-h-full px-5 pb-8 pt-16 md:px-8 md:pt-20 lg:px-12 lg:pt-24">
        <div className="mx-auto flex min-h-[calc(100vh-6rem)] w-full max-w-[960px] items-center justify-center">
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
    <div className="pointer-events-auto min-h-full px-5 pb-8 pt-16 md:px-8 md:pt-20 lg:px-12 lg:pt-24">
      <div className="mx-auto flex min-h-[calc(100vh-6rem)] w-full max-w-[1080px] flex-col">
        <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-3">
              <h1
                className="font-black leading-none tracking-[-0.06em] text-[var(--text-primary)]"
                style={{ fontSize: 'clamp(2.2rem, 3.5vw, 3.2rem)' }}
              >
                Create With AI
              </h1>
              <span className="mb-[4px] inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                <Sparkles size={14} />
                Workspace
              </span>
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

        <div className="mt-8 flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            className="flex-1 overflow-y-auto rounded-[28px] border px-4 py-5 md:px-6"
            style={surfaceStyles.panel}
          >
            <div className="flex flex-col gap-4">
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
                        {message.role === 'system' ? 'System' : message.role === 'assistant' ? 'TaskFlow AI' : 'You'}
                      </div>
                      <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                        {message.content}
                      </p>
                    </article>
                  </div>
                );
              })}

              {!isLoadingSession && !session?.messages.length ? (
                <div className="rounded-[22px] border px-4 py-4 text-[14px] text-[var(--text-secondary)]" style={surfaceStyles.panelStrong}>
                  The conversation is still loading.
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3">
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
                  className="min-h-[110px] w-full resize-none bg-transparent text-[14px] leading-relaxed text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                  disabled={isLoadingSession || isSendingMessage || isBuildingWorkspace}
                />

                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {isSendingMessage || isBuildingWorkspace
                      ? buildStatusMessage
                      : session?.can_build
                        ? 'The plan is ready. If you want, tell the AI to create the workspace and it will start.'
                        : 'The AI will keep asking until the first workspace version is clear enough to build.'}
                  </p>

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
  );
};
