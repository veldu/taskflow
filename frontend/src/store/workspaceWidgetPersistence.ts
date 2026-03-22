import { apiRequest } from '../lib/apiClient';
import type { WidgetInstance } from '../types/widget';

type UpdateWidgetInStore = (
  widgetId: string,
  updater: (widget: WidgetInstance) => WidgetInstance,
) => void;

type PendingWidgetSave = {
  timeout: ReturnType<typeof setTimeout>;
  config: Record<string, unknown>;
};

const pendingWidgetSaves = new Map<string, PendingWidgetSave>();

const saveWidgetConfig = async (widgetId: string, config: Record<string, unknown>) => {
  try {
    await apiRequest(`/widgets/${widgetId}/config`, {
      method: 'PATCH',
      body: { config },
    });
  } catch (error) {
    console.error('Error al guardar widget config', error);
  }
};

export const flushPendingWidgetSaves = async () => {
  const saves = Array.from(pendingWidgetSaves.entries());
  pendingWidgetSaves.clear();

  for (const [widgetId, { timeout, config }] of saves) {
    clearTimeout(timeout);
    await saveWidgetConfig(widgetId, config);
  }
};

export const updateWidgetConfigWithPersistence = (
  widgetId: string,
  configPatch: Record<string, unknown>,
  updateWidgetInStore: UpdateWidgetInStore,
) => {
  updateWidgetInStore(widgetId, (widget) => {
    const updatedConfig = { ...widget.config, ...configPatch };

    const existing = pendingWidgetSaves.get(widgetId);
    if (existing) {
      clearTimeout(existing.timeout);
    }

    const timeout = setTimeout(async () => {
      const pendingSave = pendingWidgetSaves.get(widgetId);
      if (!pendingSave) return;

      await saveWidgetConfig(widgetId, pendingSave.config);
      pendingWidgetSaves.delete(widgetId);
    }, 800);

    pendingWidgetSaves.set(widgetId, { timeout, config: updatedConfig });

    return { ...widget, config: updatedConfig };
  });
};
