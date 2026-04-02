import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPendingWidgetSaves, updateWidgetConfigWithPersistence } from '../../src/store/workspaceWidgetPersistence';
import { createWidget } from '../helpers/fixtures';

describe('workspaceWidgetPersistence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await flushPendingWidgetSaves();
    vi.useRealTimers();
  });

  it('applies config updates optimistically and waits for the debounce before saving', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    } as Response);

    let widget = createWidget({
      id: 'widget-1',
      config: {
        content: '<p>Before</p>',
        accent: 'blue',
      },
    });

    const updateWidgetInStore = vi.fn((widgetId: string, updater: (currentWidget: typeof widget) => typeof widget) => {
      expect(widgetId).toBe('widget-1');
      widget = updater(widget);
    });

    updateWidgetConfigWithPersistence(
      'widget-1',
      { accent: 'green', collapsed: true },
      updateWidgetInStore,
    );

    expect(widget.config).toEqual({
      content: '<p>Before</p>',
      accent: 'green',
      collapsed: true,
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(799);
    expect(globalThis.fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);

    expect(globalThis.fetch).toHaveBeenCalledWith('http://localhost:8000/api/widgets/widget-1/config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        config: {
          content: '<p>Before</p>',
          accent: 'green',
          collapsed: true,
        },
      }),
    });
  });

  it('rolls back optimistic config when persistence fails', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as Response);

    let widget = createWidget({
      id: 'widget-2',
      config: {
        content: '<p>Stable</p>',
      },
    });

    const updateWidgetInStore = vi.fn((widgetId: string, updater: (currentWidget: typeof widget) => typeof widget) => {
      expect(widgetId).toBe('widget-2');
      widget = updater(widget);
    });
    const reportError = vi.fn();

    updateWidgetConfigWithPersistence(
      'widget-2',
      { content: '<p>Broken</p>' },
      updateWidgetInStore,
      reportError,
    );

    await flushPendingWidgetSaves();

    expect(widget.config).toEqual({
      content: '<p>Stable</p>',
    });
    expect(reportError).toHaveBeenCalledWith(
      'No se pudieron guardar los cambios del widget. Se ha restaurado el estado anterior.',
    );
    consoleErrorSpy.mockRestore();
  });
});
