import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAICommandController } from '../../src/features/ai/useAICommandController';
import { applyAIOperation } from '../../src/store/workspaceAIOperations';
import { useWidgetStore } from '../../src/store/useWidgetStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../src/store/useWorkspaceUIStore';

vi.mock('../../src/store/workspaceAIOperations', () => ({
  applyAIOperation: vi.fn(),
}));

describe('useAICommandController', () => {
  it('submits AI prompts and exposes undo state for delete mutations', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'success',
        mutations: [
          {
            operation: 'DELETE',
            widget_id: 'widget-1',
            patch: {},
          },
        ],
      }),
    } as Response);

    useWorkspaceStore.setState({ activeWorkspaceId: 'workspace-1' });
    useWorkspaceUIStore.setState({ focusedWidgetId: 'widget-focus' });

    const { result } = renderHook(() => useAICommandController(() => ({ x: 320, y: 180 })));

    await act(async () => {
      await result.current.submitPrompt('delete the focused widget');
    });

    expect(globalThis.fetch).toHaveBeenCalledWith('http://localhost:8000/api/ai_input/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: 'delete the focused widget',
        workspace_id: 'workspace-1',
        focused_widget_id: 'widget-focus',
        viewport_center: { x: 320, y: 180 },
      }),
    });
    expect(applyAIOperation).toHaveBeenCalledWith('DELETE', 'widget-1', {});
    expect(result.current.undoToast).toEqual({
      message: 'Widget eliminado',
      widgetIds: ['widget-1'],
    });
  });

  it('returns the backend message when the AI response has no actionable mutations', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'error',
        error_message: 'No he entendido la orden.',
        mutations: [],
      }),
    } as Response);

    useWorkspaceStore.setState({ activeWorkspaceId: 'workspace-1' });

    const { result } = renderHook(() => useAICommandController(() => ({ x: 0, y: 0 })));

    let response: Awaited<ReturnType<typeof result.current.submitPrompt>>;
    await act(async () => {
      response = await result.current.submitPrompt('do something unclear');
    });

    expect(response).toEqual({
      unrecognizedMessage: 'No he entendido la orden.',
    });
  });

  it('returns the default fallback message when the AI response is empty', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'success',
        mutations: [],
      }),
    } as Response);

    useWorkspaceStore.setState({ activeWorkspaceId: 'workspace-1' });

    const { result } = renderHook(() => useAICommandController(() => ({ x: 0, y: 0 })));

    let response: Awaited<ReturnType<typeof result.current.submitPrompt>>;
    await act(async () => {
      response = await result.current.submitPrompt('ambiguous request');
    });

    expect(response).toEqual({
      unrecognizedMessage: 'No he capturado tu intención. Prueba a especificar un poco más lo que llevas en mente. Puedes pedirme que modifique, cree o borre lo que quieras.',
    });
  });

  it('undoes bulk deletes by reloading workspaces when there are no specific widget ids to restore', async () => {
    const loadWorkspaces = vi.fn().mockResolvedValue(undefined);
    const restoreWidget = vi.fn().mockResolvedValue(undefined);

    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'success',
        mutations: [
          {
            operation: 'BULK_DELETE',
            widget_id: 'workspace-1',
            patch: {},
          },
        ],
      }),
    } as Response);

    useWorkspaceStore.setState({
      activeWorkspaceId: 'workspace-1',
      loadWorkspaces,
    });
    useWidgetStore.setState({ restoreWidget });

    const { result } = renderHook(() => useAICommandController(() => ({ x: 0, y: 0 })));

    await act(async () => {
      await result.current.submitPrompt('delete everything');
    });

    expect(result.current.undoToast).toEqual({
      message: 'Widgets eliminados',
      widgetIds: [],
    });

    await act(async () => {
      await result.current.undoLastAIDelete();
    });

    expect(loadWorkspaces).toHaveBeenCalledTimes(1);
    expect(restoreWidget).not.toHaveBeenCalled();
    expect(result.current.undoToast).toBeNull();
  });
});
