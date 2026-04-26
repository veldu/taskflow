import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CreateWithAIView } from '../../src/features/workspaceCreation/CreateWithAIView';
import { useWorkspaceCreationStore } from '../../src/store/useWorkspaceCreationStore';
import { useWorkspaceUIStore } from '../../src/store/useWorkspaceUIStore';
import { renderWithProviders } from '../helpers/renderWithProviders';

describe('CreateWithAIView', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: vi.fn(),
    });
    useWorkspaceCreationStore.setState({
      session: {
        id: 'session-1',
        status: 'ready_to_build',
        messages: [
          {
            id: 'assistant-1',
            role: 'assistant',
            content: 'Proposal ready.',
          },
        ],
        blueprint_draft: {},
        missing_info: [],
        created_workspace_id: null,
        can_build: true,
        updated_at: new Date().toISOString(),
      },
      isLoadingSession: false,
      isSendingMessage: false,
      isBuildingWorkspace: false,
      error: null,
      lastNextAction: 'none',
      ensureSession: vi.fn().mockResolvedValue(null),
      sendMessage: vi.fn(),
      discardSession: vi.fn().mockResolvedValue(null),
      buildWorkspace: vi.fn(),
      clearError: vi.fn(),
    });
    useWorkspaceUIStore.setState({
      viewportTargetWidgetId: null,
    });
  });

  it('starts build when backend returns next_action=start_build', async () => {
    const user = userEvent.setup();
    const onWorkspaceCreated = vi.fn();
    const sendMessage = vi.fn().mockResolvedValue({
      status: 'success',
      next_action: 'start_build',
      session: {
        id: 'session-1',
        status: 'ready_to_build',
        messages: [
          {
            id: 'assistant-1',
            role: 'assistant',
            content: "Perfect, I'm going to build it.",
          },
        ],
        blueprint_draft: {},
        missing_info: [],
        created_workspace_id: null,
        can_build: true,
        updated_at: new Date().toISOString(),
      },
    });
    const buildWorkspace = vi.fn().mockResolvedValue({
      status: 'completed',
      session: {
        id: 'session-1',
        status: 'completed',
        messages: [],
        blueprint_draft: {},
        missing_info: [],
        created_workspace_id: 'workspace-1',
        can_build: false,
        updated_at: new Date().toISOString(),
      },
      workspace: {
        id: 'workspace-1',
        name: 'Omni',
        description: null,
        is_pinned: false,
        updated_at: new Date().toISOString(),
        widgets: [],
      },
    });

    useWorkspaceCreationStore.setState({
      sendMessage,
      buildWorkspace,
    });

    renderWithProviders(
      <CreateWithAIView onBack={vi.fn()} onWorkspaceCreated={onWorkspaceCreated} />,
    );

    await user.type(screen.getByPlaceholderText(/describe the work/i), 'Perfecto, hazlo');
    await user.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith('Perfecto, hazlo');
      expect(buildWorkspace).toHaveBeenCalledTimes(1);
      expect(onWorkspaceCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'workspace-1' }));
    });
  });

  it('starts build from the explicit create button without sending a chat trigger', async () => {
    const user = userEvent.setup();
    const onWorkspaceCreated = vi.fn();
    const sendMessage = vi.fn().mockResolvedValue(null);
    const buildWorkspace = vi.fn().mockResolvedValue({
      status: 'completed',
      session: {
        id: 'session-1',
        status: 'completed',
        messages: [],
        blueprint_draft: {},
        missing_info: [],
        created_workspace_id: 'workspace-2',
        can_build: false,
        updated_at: new Date().toISOString(),
      },
      workspace: {
        id: 'workspace-2',
        name: 'Omni',
        description: null,
        is_pinned: false,
        updated_at: new Date().toISOString(),
        widgets: [],
      },
    });

    useWorkspaceCreationStore.setState({
      sendMessage,
      buildWorkspace,
    });

    renderWithProviders(
      <CreateWithAIView onBack={vi.fn()} onWorkspaceCreated={onWorkspaceCreated} />,
    );

    await user.click(screen.getByRole('button', { name: /create workspace/i }));

    await waitFor(() => {
      expect(sendMessage).not.toHaveBeenCalled();
      expect(buildWorkspace).toHaveBeenCalledWith('Create the workspace now.');
      expect(onWorkspaceCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'workspace-2' }));
    });
  });

  it('does not start build when backend keeps the chat in proposal mode', async () => {
    const user = userEvent.setup();
    const onWorkspaceCreated = vi.fn();
    const sendMessage = vi.fn().mockResolvedValue({
      status: 'success',
      next_action: 'proposal_ready',
      session: {
        id: 'session-1',
        status: 'ready_to_build',
        messages: [
          {
            id: 'assistant-2',
            role: 'assistant',
            content: 'Updated proposal ready.',
          },
        ],
        blueprint_draft: {},
        missing_info: [],
        created_workspace_id: null,
        can_build: true,
        updated_at: new Date().toISOString(),
      },
    });
    const buildWorkspace = vi.fn().mockResolvedValue(null);

    useWorkspaceCreationStore.setState({
      sendMessage,
      buildWorkspace,
    });

    renderWithProviders(
      <CreateWithAIView onBack={vi.fn()} onWorkspaceCreated={onWorkspaceCreated} />,
    );

    await user.type(screen.getByPlaceholderText(/describe the work/i), 'Ajusta la propuesta');
    await user.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith('Ajusta la propuesta');
      expect(buildWorkspace).not.toHaveBeenCalled();
      expect(onWorkspaceCreated).not.toHaveBeenCalled();
    });
  });
});
