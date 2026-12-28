import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MainLayout } from '../../src/components/layout/MainLayout';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../src/store/useWorkspaceUIStore';
import { renderWithProviders } from '../helpers/renderWithProviders';
import { createWorkspace } from '../helpers/fixtures';
import type { Workspace } from '../../src/types/workspace';

vi.mock('framer-motion', async () => {
  const React = await import('react');

  const MotionDiv = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({
      children,
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      ...props
    }: React.HTMLAttributes<HTMLDivElement> & {
      initial?: unknown;
      animate?: unknown;
      exit?: unknown;
      transition?: unknown;
    }, ref) => React.createElement('div', { ...props, ref }, children),
  );

  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    motion: new Proxy({}, {
      get: () => MotionDiv,
    }),
  };
});

vi.mock('../../src/components/layout/TitleBar', () => ({
  TitleBar: ({ onGoHome }: { onGoHome: () => void }) => (
    <button type="button" onClick={onGoHome}>
      go-home
    </button>
  ),
}));

vi.mock('../../src/components/layout/Sidebar', () => ({
  Sidebar: () => <div data-testid="sidebar">sidebar</div>,
}));

vi.mock('../../src/components/layout/StartupSplash', () => ({
  StartupSplash: () => <div data-testid="startup-splash">splash</div>,
}));

vi.mock('../../src/features/home/HomeView', () => ({
  HomeView: ({
    workspaces,
    onOpenWorkspace,
    onBackToWorkspace,
    onCreateWithAI,
  }: {
    workspaces: Array<{ id: string }>;
    onOpenWorkspace: (id: string) => void;
    onBackToWorkspace: (() => void) | null;
    onCreateWithAI: () => void;
  }) => (
    <div data-testid="home-view">
      <button type="button" onClick={() => onOpenWorkspace(workspaces[0]?.id ?? 'workspace-1')}>
        open-workspace
      </button>
      <button type="button" onClick={onCreateWithAI}>
        open-create-ai
      </button>
      {onBackToWorkspace ? (
        <button type="button" onClick={onBackToWorkspace}>
          back-workspace
        </button>
      ) : null}
    </div>
  ),
}));

vi.mock('../../src/features/workspace/WorkspaceView', () => ({
  WorkspaceView: () => <div data-testid="workspace-view">workspace</div>,
}));

vi.mock('../../src/features/workspaceCreation/CreateWithAIView', () => ({
  CreateWithAIView: ({
    onBack,
    onWorkspaceCreated,
  }: {
    onBack: () => void;
    onWorkspaceCreated: (workspace: Workspace) => void;
  }) => (
    <div data-testid="create-with-ai-view">
      <button type="button" onClick={onBack}>
        back-from-create-ai
      </button>
      <button type="button" onClick={() => onWorkspaceCreated(createWorkspace({ id: 'workspace-created', name: 'AI Space' }))}>
        finish-create-ai
      </button>
    </div>
  ),
}));

vi.mock('../../src/features/tasks/TaskDetailsModalHost', () => ({
  TaskDetailsModalHost: () => <div data-testid="task-details-host" />,
}));

vi.mock('../../src/components/ui/AlertModal', () => ({
  AlertModal: ({ isOpen, title }: { isOpen: boolean; title: string }) => (
    isOpen ? <div data-testid="alert-modal">{title}</div> : null
  ),
}));

vi.mock('../../src/components/ui/CreateWorkspaceModal', () => ({
  CreateWorkspaceModal: ({ isOpen }: { isOpen: boolean }) => (
    isOpen ? <div data-testid="create-workspace-modal" /> : null
  ),
}));

vi.mock('../../src/components/ui/WidgetSelectorModal', () => ({
  WidgetSelectorModal: ({ isOpen }: { isOpen: boolean }) => (
    isOpen ? <div data-testid="widget-selector-modal" /> : null
  ),
}));

vi.mock('../../src/components/ui/AIInputBar', () => ({
  AIInputBar: () => <div data-testid="ai-input-bar">ai-input</div>,
}));

vi.mock('../../src/components/ui/UndoToast', () => ({
  UndoToast: ({ message }: { message: string }) => <div data-testid="undo-toast">{message}</div>,
}));

vi.mock('../../src/components/ui/ErrorToast', () => ({
  ErrorToast: ({ message }: { message: string }) => <div data-testid="error-toast">{message}</div>,
}));

vi.mock('../../src/components/ui/SettingsModal', () => ({
  SettingsModal: ({ isOpen }: { isOpen: boolean }) => (
    isOpen ? <div data-testid="settings-modal" /> : null
  ),
}));

vi.mock('../../src/features/ai/useAICommandController', () => ({
  useAICommandController: () => ({
    undoToast: null,
    dismissUndoToast: vi.fn(),
    submitPrompt: vi.fn(),
    undoLastAIDelete: vi.fn(),
  }),
}));

describe('MainLayout', () => {
  it('loads workspaces on mount and shows the global error toast in home view', async () => {
    const loadWorkspaces = vi.fn().mockResolvedValue(undefined);
    const clearError = vi.fn(() => useWorkspaceStore.setState({ error: undefined }));

    useWorkspaceStore.setState({
      workspaces: [createWorkspace()],
      activeWorkspaceId: null,
      isLoading: false,
      error: 'Backend offline',
      loadWorkspaces,
      clearError,
    });

    renderWithProviders(<MainLayout />);

    await waitFor(() => {
      expect(loadWorkspaces).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByTestId('home-view')).toBeInTheDocument();
    expect(screen.getByTestId('error-toast')).toHaveTextContent('Backend offline');
  });

  it('moves from home to workspace and back to the previous workspace context', async () => {
    const user = userEvent.setup();
    const workspace = createWorkspace({ id: 'workspace-1' });

    useSettingsStore.setState((state) => ({
      settings: {
        ...state.settings,
        interface: {
          ...state.settings.interface,
          sidebarOpenOnLaunch: false,
        },
      },
    }));
    useWorkspaceUIStore.setState({
      recentWorkspaceIds: ['workspace-1'],
    });
    useWorkspaceStore.setState({
      workspaces: [workspace],
      activeWorkspaceId: null,
      isLoading: false,
      error: undefined,
      loadWorkspaces: vi.fn().mockResolvedValue(undefined),
      setActiveWorkspace: (id) => {
        useWorkspaceStore.setState({ activeWorkspaceId: id });
      },
    });

    renderWithProviders(<MainLayout />);

    expect(screen.getByTestId('home-view')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'open-workspace' }));
    expect(screen.getByTestId('workspace-view')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'go-home' }));
    expect(screen.getByTestId('home-view')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'back-workspace' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'back-workspace' }));
    expect(screen.getByTestId('workspace-view')).toBeInTheDocument();
  });

  it('opens the Create With AI view from home and returns back to home', async () => {
    const user = userEvent.setup();

    useWorkspaceStore.setState({
      workspaces: [createWorkspace({ id: 'workspace-1' })],
      activeWorkspaceId: null,
      isLoading: false,
      error: undefined,
      loadWorkspaces: vi.fn().mockResolvedValue(undefined),
    });

    renderWithProviders(<MainLayout />);

    await user.click(screen.getByRole('button', { name: 'open-create-ai' }));
    expect(screen.getByTestId('create-with-ai-view')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'back-from-create-ai' }));
    expect(screen.getByTestId('home-view')).toBeInTheDocument();
  });

  it('opens the created workspace after the AI flow completes', async () => {
    const user = userEvent.setup();
    const hydrateWorkspace = vi.fn(async (workspace: Workspace) => {
      useWorkspaceStore.setState((state) => ({
        workspaces: [...state.workspaces, workspace],
        activeWorkspaceId: workspace.id,
      }));
    });

    useWorkspaceStore.setState({
      workspaces: [createWorkspace({ id: 'workspace-1' })],
      activeWorkspaceId: null,
      isLoading: false,
      error: undefined,
      loadWorkspaces: vi.fn().mockResolvedValue(undefined),
      hydrateWorkspace,
      setActiveWorkspace: (id) => {
        useWorkspaceStore.setState({ activeWorkspaceId: id });
      },
    });

    renderWithProviders(<MainLayout />);

    await user.click(screen.getByRole('button', { name: 'open-create-ai' }));
    expect(screen.getByTestId('create-with-ai-view')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'finish-create-ai' }));

    expect(await screen.findByTestId('workspace-view')).toBeInTheDocument();
    expect(hydrateWorkspace).toHaveBeenCalledWith(expect.objectContaining({ id: 'workspace-created' }));
  });
});
