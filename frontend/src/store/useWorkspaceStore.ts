import { create } from 'zustand';
import type { Workspace } from '../types/workspace';
import type { WidgetInstance, WidgetLayout } from '../types/widget';
import { WIDGET_CATALOG } from '../lib/widgetCatalog';
import { createDefaultKanbanConfig } from '../features/KanbanWidget/kanbanUtils';

const BASE_API = 'http://localhost:8000/api';

const getDefaultWidgetConfig = (type: string): WidgetInstance['config'] => {
  if (type === 'kanban') {
    return createDefaultKanbanConfig();
  }

  return {};
};

// Este store centraliza el estado de los workspaces y sus widgets.
// Se usa desde los componentes para leer y modificar datos (crear workspace,
// mover widgets, actualizar la configuración de los widgets, etc.).
//
// Está pensado para funcionar como "single source of truth" en la UI:
// - cualquier componente que use `useWorkspaceStore` verá la misma información.
// - las acciones actualizan el estado local y, cuando toca, persisten al backend.
export type WorkspaceStore = {
  // Lista de todos los workspaces cargados desde el backend.
  workspaces: Workspace[];
  // ID del workspace actualmente visible/activo.
  activeWorkspaceId: string | null;
  // Indicador de carga para mostrar spinners, etc.
  isLoading: boolean;
  // Mensaje de error si algo falla en las llamadas a la API.
  error?: string;
  // Widget enfocado actualmente por el usuario para contexto de IA
  focusedWidgetId: string | null;

  // Actions
  loadWorkspaces: () => Promise<void>;
  setActiveWorkspace: (id: string | null) => void;
  setFocusedWidgetId: (id: string | null) => void;
  createWorkspace: (name?: string) => Promise<Workspace | null>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;
  togglePin: (workspaceId: string) => Promise<void>;
  renameWorkspace: (workspaceId: string, name: string) => Promise<void>;

  addWidget: (type: string, center?: { x: number; y: number }) => Promise<WidgetInstance | null>;
  archiveWidget: (widgetId: string) => Promise<void>;
  moveWidget: (widgetId: string, layout: WidgetLayout) => Promise<void>;
  updateWidgetConfig: (widgetId: string, configPatch: Record<string, unknown>) => void;
  applyAIOperation: (operation: string, widgetId: string, patch: Record<string, any>) => void;
  restoreWidget: (widgetId: string) => Promise<void>;
};

// Helper para crear un nuevo objeto de workspace basado en el anterior.
// Se usa internamente cuando solo queremos actualizar campos concretos
// (p.ej. cambiar el nombre o cambiar el pin).
const createWorkspacePatch = (workspace: Workspace, patch: Partial<Workspace>): Workspace => ({
  ...workspace,
  ...patch,
});

// El store principal de la aplicación.
// - `set` permite actualizar el estado local.
// - `get` permite leer el estado actual.
export const useWorkspaceStore = create<WorkspaceStore>()((set, get) => {
  type PendingWidgetSave = {
    timeout: ReturnType<typeof setTimeout>;
    config: Record<string, unknown>;
  };

  // Guardamos aquí timers de guardado diferido para cada widget.
  // Esto permite hacer debounce al salvar la configuración (por ejemplo, cuando el usuario escribe en una nota)
  const pendingWidgetSaves = new Map<string, PendingWidgetSave>();

  // Actualiza un widget en el estado local sin tocar el backend.
  // Se usa para reflejar cambios inmediatamente en la UI.
  const updateWidgetInStore = (widgetId: string, updater: (widget: WidgetInstance) => WidgetInstance) => {
    set((state) => {
      const workspaces = state.workspaces.map((ws) => {
        const widgets = ws.widgets.map((w) => (w.id === widgetId ? updater(w) : w));
        return { ...ws, widgets };
      });
      return { ...state, workspaces };
    });
  };

  // Hace el PATCH en el backend para guardar la configuración del widget.
  // Esta función se utiliza tanto desde el debounce como desde el flush.
  const saveWidgetConfig = async (widgetId: string, config: Record<string, unknown>) => {
    try {
      await fetch(`${BASE_API}/widgets/${widgetId}/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });
    } catch (error) {
      console.error('Error al guardar widget config', error);
    }
  };

  // Fuerza la persistencia de todos los cambios pendientes (debounce) en este momento.
  // Se ejecuta antes de cambiar de workspace o antes de recargar la lista de workspaces.
  const flushPendingWidgetSaves = async () => {
    const saves = Array.from(pendingWidgetSaves.entries());
    pendingWidgetSaves.clear();

    for (const [widgetId, { timeout, config }] of saves) {
      clearTimeout(timeout);
      await saveWidgetConfig(widgetId, config);
    }
  };

  return {
    workspaces: [],
    activeWorkspaceId: null,
    focusedWidgetId: null,
    isLoading: false,
    error: undefined,

    setFocusedWidgetId: (id: string | null) => set({ focusedWidgetId: id }),

    // --- CARGA / SELECCIÓN DE WORKSPACES ---
    // Trae la lista de workspaces desde el backend y establece el primero como activo.
    loadWorkspaces: async () => {
      // Guardamos cambios pendientes antes de recargar la lista
      await flushPendingWidgetSaves();
      set({ isLoading: true, error: undefined });
      try {
        const res = await fetch(`${BASE_API}/workspaces/`);
        if (!res.ok) throw new Error(`Error cargando workspaces: ${res.status}`);
        const workspaces: Workspace[] = await res.json();
        set((state) => {
          const stillExists = workspaces.some(ws => ws.id === state.activeWorkspaceId);
          const activeWorkspaceId = stillExists ? state.activeWorkspaceId : (workspaces[0]?.id ?? null);
          return { workspaces, activeWorkspaceId, isLoading: false };
        });
      } catch (error: any) {
        console.error(error);
        set({ isLoading: false, error: error?.message ?? 'Error desconocido' });
      }
    },

    // Cambia el workspace activo. Antes, fuerza el guardado de cualquier widget pendiente.
    setActiveWorkspace: (id: string | null) => {
      // Aseguramos guardar cualquier cambio pendiente antes de cambiar de workspace
      flushPendingWidgetSaves();
      set({ activeWorkspaceId: id, focusedWidgetId: null });
    },

    // Crea un nuevo workspace en el backend y lo añade al estado local.
    // Al crear un workspace se convierte automáticamente en el activo.
    createWorkspace: async (name = 'Espacio de Trabajo') => {
      try {
        const res = await fetch(`${BASE_API}/workspaces/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (!res.ok) throw new Error(`Error creando workspace: ${res.status}`);
        const workspace: Workspace = await res.json();
        set((state) => ({
          workspaces: [...state.workspaces, workspace],
          activeWorkspaceId: workspace.id,
        }));
        return workspace;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    // Elimina un workspace localmente y en el backend.
    // Si el workspace eliminado era el activo, selecciona el siguiente disponible.
    deleteWorkspace: async (workspaceId: string) => {
      set((state) => ({
        workspaces: state.workspaces.filter((ws) => ws.id !== workspaceId),
        activeWorkspaceId: state.activeWorkspaceId === workspaceId ? state.workspaces[0]?.id ?? null : state.activeWorkspaceId,
        focusedWidgetId: state.activeWorkspaceId === workspaceId ? null : state.focusedWidgetId,
      }));

      try {
        const res = await fetch(`${BASE_API}/workspaces/${workspaceId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error(`Error eliminando workspace: ${res.status}`);
      } catch (error) {
        console.error(error);
      }
    },

    // Cambia el estado de "pineado" del workspace.
    // Se guarda localmente y se sincroniza con el backend.
    togglePin: async (workspaceId: string) => {
      const workspace = get().workspaces.find((ws) => ws.id === workspaceId);
      if (!workspace) return;

      const newPin = !workspace.is_pinned;
      set((state) => ({
        workspaces: state.workspaces
          .map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { is_pinned: newPin }) : ws))
          .sort((a, b) => (a.is_pinned === b.is_pinned ? 0 : a.is_pinned ? -1 : 1)),
      }));

      try {
        await fetch(`${BASE_API}/workspaces/${workspaceId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_pinned: newPin }),
        });
      } catch (error) {
        console.error('Error al pinear workspace', error);
      }
    },

    // Cambia el nombre del workspace tanto localmente como en el backend.
    renameWorkspace: async (workspaceId: string, name: string) => {
      set((state) => ({
        workspaces: state.workspaces.map((ws) => (ws.id === workspaceId ? createWorkspacePatch(ws, { name }) : ws)),
      }));

      try {
        await fetch(`${BASE_API}/workspaces/${workspaceId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
      } catch (error) {
        console.error('Error renombrando workspace', error);
      }
    },

    // Añade un widget nuevo al workspace activo. Se crea en el backend y se agrega al estado.
    // Usa el catálogo de widgets para obtener valores por defecto (tamaño, título, etc.).
    // Si se proporciona `center`, el widget se posicionará centrado en ese punto.
    addWidget: async (type: string, center?: { x: number; y: number }) => {
      const activeId = get().activeWorkspaceId;
      if (!activeId) return null;

      const widgetDef = WIDGET_CATALOG.find((w) => w.type === type);
      if (!widgetDef) return null;

      const layout = {
        x: center ? center.x - widgetDef.defaultWidth / 2 : 100 + Math.random() * 50,
        y: center ? center.y - widgetDef.defaultHeight / 2 : 100 + Math.random() * 50,
        w: widgetDef.defaultWidth,
        h: widgetDef.defaultHeight,
        zIndex: 100,
      };

      try {
        const res = await fetch(`${BASE_API}/widgets/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: widgetDef.title,
            type,
            workspace_id: activeId,
            config: getDefaultWidgetConfig(type),
            layout,
          }),
        });
        if (!res.ok) throw new Error(`Error creando widget: ${res.status}`);
        const widget: WidgetInstance = await res.json();

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === activeId ? { ...ws, widgets: [...ws.widgets, widget] } : ws
          ),
        }));
        return widget;
      } catch (error) {
        console.error(error);
        return null;
      }
    },

    // Mueve el widget y lo guarda en el backend (layout).
    archiveWidget: async (widgetId: string) => {
      const previousState = get().workspaces;
      const wasFocused = get().focusedWidgetId === widgetId;

      set((state) => ({
        workspaces: state.workspaces.map((ws) => ({
          ...ws,
          widgets: ws.widgets.filter((w) => w.id !== widgetId),
        })),
        focusedWidgetId: wasFocused ? null : state.focusedWidgetId,
      }));

      try {
        const res = await fetch(`${BASE_API}/widgets/${widgetId}/archive`, {
          method: 'PATCH',
        });
        if (!res.ok) throw new Error(`Error archivando widget: ${res.status}`);
      } catch (error) {
        console.error('Error archivando widget', error);
        set({ workspaces: previousState, focusedWidgetId: wasFocused ? widgetId : get().focusedWidgetId });
      }
    },

    // Mueve el widget y lo guarda en el backend (layout).
    moveWidget: async (widgetId: string, layout: WidgetLayout) => {
      // Actualizamos primero en el estado local para que el arrastre sea fluido.
      updateWidgetInStore(widgetId, (w) => ({ ...w, layout }));

      try {
        await fetch(`${BASE_API}/widgets/${widgetId}/layout`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ layout }),
        });
      } catch (error) {
        console.error('Error moviendo widget', error);
      }
    },

    // Actualiza la configuración del widget (ej: texto de la nota) con debounce.
    // Se guarda localmente inmediatamente y se persiste en el backend después de 800ms.
    updateWidgetConfig: (widgetId: string, configPatch: Record<string, unknown>) => {
      updateWidgetInStore(widgetId, (w) => {
        const updatedConfig = { ...w.config, ...configPatch };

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

        return { ...w, config: updatedConfig };
      });
    },

    // Aplica los cambios de IA de forma optimista
    applyAIOperation: (operation: string, widgetId: string, patch: Record<string, any>) => {
      const activeId = get().activeWorkspaceId;
      if (!activeId) return;

      if (operation === 'CREATE') {
        // En una creación ideal el backend devuelve el objeto completo,
        // pero aquí inferimos valores por defecto.
        const newWidget: WidgetInstance = {
          id: widgetId,
          type: patch.type || 'notes',
          name: patch.title || 'Nueva Nota',
          config: patch.config || { content: patch.content || '' },
          layout: patch.layout || { x: 500, y: 400, w: 550, h: 600, zIndex: 100 }
        };

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === activeId ? { ...ws, widgets: [...ws.widgets, newWidget] } : ws
          ),
        }));
      } else if (operation === 'UPDATE') {
        updateWidgetInStore(widgetId, (w) => {
          if (patch.config !== undefined) {
            return {
              ...w,
              name: patch.title ?? w.name,
              config: patch.config,
            };
          }

          const newConfig = { ...w.config };
          if (patch.content !== undefined) newConfig.content = patch.content;

          return {
            ...w,
            name: patch.title ?? w.name,
            config: newConfig
          };
        });
      } else if (operation === 'DELETE' || operation === 'ARCHIVE') {
        set((state) => ({
          workspaces: state.workspaces.map((ws) => ({
            ...ws,
            widgets: ws.widgets.filter((w) => w.id !== widgetId),
          })),
          focusedWidgetId: state.focusedWidgetId === widgetId ? null : state.focusedWidgetId,
        }));
      } else if (operation === 'BULK_DELETE' || operation === 'BULK_ARCHIVE') {
        const targetType = patch.target_type || patch.type || 'all';
        set((state) => {
          const focusedWidget = state.focusedWidgetId ? 
            state.workspaces.flatMap(ws => ws.widgets).find(w => w.id === state.focusedWidgetId) : null;
          
          const willDeleteFocused = focusedWidget && (targetType === 'all' || focusedWidget.type === targetType);

          return {
            workspaces: state.workspaces.map((ws) => ({
              ...ws,
              widgets: ws.widgets.filter((w) =>
                targetType === 'all' ? false : w.type !== targetType
              ),
            })),
            focusedWidgetId: willDeleteFocused ? null : state.focusedWidgetId,
          };
        });
      } else if (operation === 'BULK_UPDATE') {
        const targetType = patch.target_type;
        set((state) => ({
          workspaces: state.workspaces.map((ws) => ({
            ...ws,
            widgets: ws.widgets.map((w) => {
              if (targetType !== 'all' && w.type !== targetType) return w;
              return {
                ...w,
                name: patch.title ?? w.name,
                config: {
                  ...w.config,
                  ...(patch.content !== undefined ? { content: patch.content } : {}),
                },
              };
            }),
          })),
        }));
      } else if (operation === 'RESTORE') {
        // Reinyectar widget restaurado al workspace activo
        const restoredWidget: WidgetInstance = {
          id: widgetId,
          type: patch.type || 'notes',
          name: patch.title || 'Widget Restaurado',
          config: patch.config || { content: patch.content || '' },
          layout: patch.layout || { x: 500, y: 400, w: 550, h: 600, zIndex: 100 },
        };

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === activeId ? { ...ws, widgets: [...ws.widgets, restoredWidget] } : ws
          ),
        }));
      } else if (operation === 'BULK_RESTORE') {
        // Dado que un Bulk Restore restaura múltiples widgets cuyos estados y configuraciones
        // desconocemos localmente, solicitamos hacer un reload completo desde el backend
        get().loadWorkspaces();
      }
    },

    // Restaura un widget archivado (Undo de Soft-Delete)
    restoreWidget: async (widgetId: string) => {
      try {
        const res = await fetch(`${BASE_API}/widgets/${widgetId}/restore`, {
          method: 'PATCH',
        });
        if (!res.ok) throw new Error(`Error restaurando widget: ${res.status}`);
        const data = await res.json();
        const w = data.widget;

        const restoredWidget: WidgetInstance = {
          id: w.id,
          type: w.type,
          name: w.name,
          config: w.config,
          layout: w.layout,
          workspace_id: w.workspace_id,
        };

        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === w.workspace_id
              ? { ...ws, widgets: [...ws.widgets, restoredWidget] }
              : ws
          ),
        }));
      } catch (error) {
        console.error('Error restaurando widget', error);
      }
    },
  };
});
