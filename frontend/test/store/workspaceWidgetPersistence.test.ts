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

  it('isolates nested config snapshots so a failed rollback does not keep shared references', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as Response);

    const sharedColumns = {
      todo: {
        id: 'todo',
        title: 'Todo',
        color: '#64748b',
        kind: 'pending' as const,
      },
    };
    const sharedOrder = ['todo'];

    let widgetA = createWidget({
      id: 'widget-a',
      config: {
        version: 6,
        workflowId: null,
        completionMode: 'manual',
        taskTypeIds: [],
        columnOrder: sharedOrder,
        columns: sharedColumns,
        tagCatalog: [],
      },
    });
    const widgetB = createWidget({
      id: 'widget-b',
      config: {
        version: 6,
        workflowId: null,
        completionMode: 'manual',
        taskTypeIds: [],
        columnOrder: sharedOrder,
        columns: sharedColumns,
        tagCatalog: [],
      },
    });

    const updateWidgetInStore = vi.fn((widgetId: string, updater: (currentWidget: typeof widgetA) => typeof widgetA) => {
      expect(widgetId).toBe('widget-a');
      widgetA = updater(widgetA);
    });

    updateWidgetConfigWithPersistence(
      'widget-a',
      {
        columns: {
          ...sharedColumns,
          todo: {
            ...sharedColumns.todo,
            title: 'Doing',
          },
        },
      },
      updateWidgetInStore,
    );

    await flushPendingWidgetSaves();

    expect((widgetA.config as { columns: typeof sharedColumns }).columns.todo.title).toBe('Todo');
    expect((widgetB.config as { columns: typeof sharedColumns }).columns.todo.title).toBe('Todo');
    expect((widgetA.config as { columns: typeof sharedColumns }).columns).not.toBe(sharedColumns);
    expect((widgetA.config as { columnOrder: string[] }).columnOrder).not.toBe(sharedOrder);
    consoleErrorSpy.mockRestore();
  });
});
