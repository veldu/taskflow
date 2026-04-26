import { apiRequest } from '../lib/apiClient';
import { deepClone } from '../lib/deepClone';
import type { WidgetInstance } from '../types/widget';

type UpdateWidgetInStore = (
  widgetId: string,
  updater: (widget: WidgetInstance) => WidgetInstance,
) => void;

type PersistErrorReporter = (message: string) => void;

type PendingWidgetSave = {
  timeout: ReturnType<typeof setTimeout>;
  config: Record<string, unknown>;
  rollbackConfig: Record<string, unknown>;
  updateWidgetInStore: UpdateWidgetInStore;
  reportError?: PersistErrorReporter;
  onPersisted?: () => void | Promise<void>;
};

const pendingWidgetSaves = new Map<string, PendingWidgetSave>();

const rollbackPendingSave = (
  widgetId: string,
  pendingSave: PendingWidgetSave,
  error: unknown,
) => {
  pendingSave.updateWidgetInStore(widgetId, (widget) => ({
    ...widget,
    config: pendingSave.rollbackConfig,
  }));
  pendingSave.reportError?.('No se pudieron guardar los cambios del widget. Se ha restaurado el estado anterior.');
  console.error('Error al guardar widget config', error);
};

const saveWidgetConfig = async (widgetId: string, pendingSave: PendingWidgetSave) => {
  try {
    await apiRequest(`/widgets/${widgetId}/config`, {
      method: 'PATCH',
      body: { config: pendingSave.config },
    });
    await pendingSave.onPersisted?.();
    return true;
  } catch (error) {
    rollbackPendingSave(widgetId, pendingSave, error);
    return false;
  }
};

export const flushPendingWidgetSaves = async () => {
  const saves = Array.from(pendingWidgetSaves.entries());
  pendingWidgetSaves.clear();

  for (const [widgetId, pendingSave] of saves) {
    const { timeout } = pendingSave;
    clearTimeout(timeout);
    await saveWidgetConfig(widgetId, pendingSave);
  }
};

export const updateWidgetConfigWithPersistence = (
  widgetId: string,
  configPatch: object,
  updateWidgetInStore: UpdateWidgetInStore,
  reportError?: PersistErrorReporter,
  onPersisted?: () => void | Promise<void>,
) => {
  updateWidgetInStore(widgetId, (widget) => {
    const currentConfig = widget.config && typeof widget.config === 'object'
      ? deepClone(widget.config as Record<string, unknown>)
      : {};
    const nextPatch = deepClone(configPatch as Record<string, unknown>);
    const updatedConfig = {
      ...currentConfig,
      ...nextPatch,
    };

    const existing = pendingWidgetSaves.get(widgetId);
    if (existing) {
      clearTimeout(existing.timeout);
    }

    const timeout = setTimeout(async () => {
      const pendingSave = pendingWidgetSaves.get(widgetId);
      if (!pendingSave) return;

      await saveWidgetConfig(widgetId, pendingSave);
      pendingWidgetSaves.delete(widgetId);
    }, 300);

    pendingWidgetSaves.set(widgetId, {
      timeout,
      config: deepClone(updatedConfig),
      rollbackConfig: existing?.rollbackConfig ?? currentConfig,
      updateWidgetInStore,
      reportError,
      onPersisted,
    });

    return { ...widget, config: updatedConfig };
  });
};
