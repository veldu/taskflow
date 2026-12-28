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

    await vi.advanceTimersByTimeAsync(299);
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

  const setupDeferredSaves = () => {
    const requests: Array<{ content: string; finish: (ok: boolean) => void }> = [];
    vi.mocked(globalThis.fetch).mockImplementation((_url, options) => new Promise((resolve) => {
      requests.push({
        content: JSON.parse(String(options?.body)).config.content,
        finish: (ok) => resolve({ ok, status: ok ? 200 : 500, json: async () => ({}) } as Response),
      });
    }));

    let widget = createWidget({ id: 'widget-race', config: { content: 'base' } });
    const reportError = vi.fn();
    const edit = (content: string) => updateWidgetConfigWithPersistence(
      'widget-race',
      { content },
      (_widgetId, updater) => { widget = updater(widget); },
      reportError,
    );

    return { requests, reportError, edit, getContent: () => (widget.config as { content: string }).content };
  };

  it('sends edits made while a previous save is still in flight, one request at a time', async () => {
    const { requests, edit, getContent } = setupDeferredSaves();

    edit('first');
    await vi.advanceTimersByTimeAsync(300);
    edit('second');
    await vi.advanceTimersByTimeAsync(1000);
    expect(requests.map((request) => request.content)).toEqual(['first']);

    requests[0].finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests.map((request) => request.content)).toEqual(['first', 'second']);

    requests[1].finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(getContent()).toBe('second');
  });

  it('keeps newer edits when an older save fails and rolls back to the last confirmed config', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { requests, reportError, edit, getContent } = setupDeferredSaves();

    edit('first');
    await vi.advanceTimersByTimeAsync(300);
    edit('second');
    requests[0].finish(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(getContent()).toBe('second');
    expect(reportError).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300);
    requests[1].finish(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(getContent()).toBe('base');
    expect(reportError).toHaveBeenCalledTimes(1);
    consoleErrorSpy.mockRestore();
  });

  it('flush waits for in-flight saves as well as pending ones', async () => {
    const { requests, edit } = setupDeferredSaves();
    const onFlushed = vi.fn();

    edit('first');
    await vi.advanceTimersByTimeAsync(300);
    edit('second');
    void flushPendingWidgetSaves().then(onFlushed);

    requests[0].finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(onFlushed).not.toHaveBeenCalled();
    requests[1].finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(onFlushed).toHaveBeenCalledTimes(1);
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
