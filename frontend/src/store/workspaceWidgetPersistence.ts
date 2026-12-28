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

const WIDGET_CONFIG_SAVE_DEBOUNCE_MS = 300;

// Ediciones que todavía no se han enviado al backend.
const pendingWidgetSaves = new Map<string, PendingWidgetSave>();
// Peticiones en curso. Como mucho una por widget, para que lleguen en orden.
const inFlightWidgetSaves = new Map<string, Promise<boolean>>();

const handleFailedSave = (
  widgetId: string,
  failedSave: PendingWidgetSave,
  error: unknown,
) => {
  console.error('Error al guardar widget config', error);

  // Si hay una edición más nueva esperando, no la pisamos: ella enviará el config completo.
  // Solo heredará el último estado que el backend sí confirmó, por si también falla.
  const newerSave = pendingWidgetSaves.get(widgetId);
  if (newerSave) {
    newerSave.rollbackConfig = failedSave.rollbackConfig;
    return;
  }

  failedSave.updateWidgetInStore(widgetId, (widget) => ({
    ...widget,
    config: failedSave.rollbackConfig,
  }));
  failedSave.reportError?.('No se pudieron guardar los cambios del widget. Se ha restaurado el estado anterior.');
};

const sendWidgetConfig = async (widgetId: string, save: PendingWidgetSave): Promise<boolean> => {
  try {
    await apiRequest(`/widgets/${widgetId}/config`, {
      method: 'PATCH',
      body: { config: save.config },
    });
    return true;
  } catch (error) {
    handleFailedSave(widgetId, save, error);
    return false;
  } finally {
    inFlightWidgetSaves.delete(widgetId);
  }
};

const persistPendingSave = async (widgetId: string): Promise<void> => {
  while (inFlightWidgetSaves.has(widgetId)) {
    await inFlightWidgetSaves.get(widgetId);
  }

  const save = pendingWidgetSaves.get(widgetId);
  if (!save) {
    return;
  }

  // Se retira antes de enviar: lo que se edite durante la petición crea un guardado nuevo.
  clearTimeout(save.timeout);
  pendingWidgetSaves.delete(widgetId);

  const request = sendWidgetConfig(widgetId, save);
  inFlightWidgetSaves.set(widgetId, request);
  const wasSaved = await request;

  if (wasSaved) {
    try {
      await save.onPersisted?.();
    } catch (error) {
      console.error('Error sincronizando tras guardar widget config', error);
    }
  }
};

export const flushPendingWidgetSaves = async () => {
  const widgetIds = new Set([...pendingWidgetSaves.keys(), ...inFlightWidgetSaves.keys()]);
  await Promise.all(Array.from(widgetIds, persistPendingSave));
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

    const timeout = setTimeout(() => {
      void persistPendingSave(widgetId);
    }, WIDGET_CONFIG_SAVE_DEBOUNCE_MS);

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
