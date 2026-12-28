import { useCallback, useState } from 'react';
import { APIError, apiRequest } from '../../lib/apiClient';
import { useAISettingsStore } from '../../store/useAISettingsStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { applyAIOperation } from '../../store/workspaceAIOperations';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import type { AICommandResponse } from '../../types/widget';

const UNRECOGNIZED_AI_INTENT_MESSAGE = 'No he capturado tu intención. Prueba a especificar un poco más lo que llevas en mente. Puedes pedirme que modifique, cree o borre lo que quieras.';
const AI_PROVIDER_ERROR_MESSAGE = 'El proveedor de IA ha fallado o ha rechazado la petición. Revisa la API key, la URL y el modelo en Ajustes.';
const AI_REQUEST_FAILED_MESSAGE = 'No se ha podido completar la petición de IA. Inténtalo de nuevo.';

type UndoToastState = {
  message: string;
  widgetIds: string[];
} | null;

export const useAICommandController = (
  getViewportCenter: () => { x: number; y: number } | null,
) => {
  const [undoToast, setUndoToast] = useState<UndoToastState>(null);

  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const loadWorkspaces = useWorkspaceStore((state) => state.loadWorkspaces);
  const focusedWidgetId = useWorkspaceUIStore((state) => state.focusedWidgetId);
  const restoreWidget = useWidgetStore((state) => state.restoreWidget);

  const dismissUndoToast = useCallback(() => setUndoToast(null), []);

  const submitPrompt = useCallback(async (text: string) => {
    if (!activeWorkspaceId) {
      console.error('No hay workspace activo para inyectar comandos IA.');
      return { unrecognizedMessage: UNRECOGNIZED_AI_INTENT_MESSAGE };
    }

    const aiSettings = useAISettingsStore.getState().settings;
    if (aiSettings?.execution_mode === 'cloud' && aiSettings.connection_status !== 'ready') {
      return {
        unrecognizedMessage: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.',
      };
    }

    try {
      const userTimezone = useSettingsStore.getState().settings.profile.timezone;
      const data = await apiRequest<AICommandResponse>('/ai_input/', {
        method: 'POST',
        body: {
          prompt: text,
          workspace_id: activeWorkspaceId,
          focused_widget_id: focusedWidgetId,
          viewport_center: getViewportCenter(),
          user_timezone: userTimezone,
        },
      });

      const hasMutations = Array.isArray(data.mutations) && data.mutations.length > 0;

      if (data.status === 'success' && hasMutations) {
        const deletedIds: string[] = [];
        let isBulkDelete = false;

        data.mutations?.forEach((mutation) => {
          applyAIOperation(mutation.operation, mutation.widget_id, mutation.patch);

          if (mutation.operation === 'DELETE' || mutation.operation === 'ARCHIVE') {
            deletedIds.push(mutation.widget_id);
          } else if (mutation.operation === 'BULK_DELETE' || mutation.operation === 'BULK_ARCHIVE') {
            isBulkDelete = true;
          }
        });

        if (isBulkDelete) {
          setUndoToast({
            message: 'Widgets eliminados',
            widgetIds: [],
          });
        } else if (deletedIds.length > 0) {
          setUndoToast({
            message: deletedIds.length > 1 ? 'Widgets eliminados' : 'Widget eliminado',
            widgetIds: deletedIds,
          });
        }
        return;
      }

      if (data.status === 'success' && data.ai_message) {
        return { aiMessage: data.ai_message };
      }

      if (data.status === 'error' || !hasMutations) {
        return { unrecognizedMessage: data.error_message || UNRECOGNIZED_AI_INTENT_MESSAGE };
      }
    } catch (error) {
      console.error('Failed to connect to AI backend:', error);
      if (error instanceof APIError && error.code === 'cloud_mode_not_ready') {
        return {
          unrecognizedMessage: 'Cloud mode needs a valid API key and full model configuration before AI actions can run.',
        };
      }
      if (error instanceof APIError && error.code === 'cloud_provider_error') {
        return { unrecognizedMessage: AI_PROVIDER_ERROR_MESSAGE };
      }
      return { unrecognizedMessage: AI_REQUEST_FAILED_MESSAGE };
    }
  }, [activeWorkspaceId, focusedWidgetId, getViewportCenter]);

  const undoLastAIDelete = useCallback(async () => {
    if (!undoToast) {
      return;
    }

    for (const id of undoToast.widgetIds) {
      await restoreWidget(id);
    }

    if (undoToast.widgetIds.length === 0) {
      await loadWorkspaces();
    }

    setUndoToast(null);
  }, [loadWorkspaces, restoreWidget, undoToast]);

  return {
    undoToast,
    dismissUndoToast,
    submitPrompt,
    undoLastAIDelete,
  };
};
