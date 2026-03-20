// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar';
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import { AlertModal } from '../ui/AlertModal';
import { WidgetSelectorModal } from '../ui/WidgetSelectorModal';
import { AIInputBar } from '../ui/AIInputBar';
import { UndoToast } from '../ui/UndoToast';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

const UNRECOGNIZED_AI_INTENT_MESSAGE = 'No he capturado tu intención. Prueba a especificar un poco más lo que llevas en mente. Puedes pedirme que modifique, cree o borre lo que quieras.';

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<string | null>(null);
  const [isWidgetSelectorOpen, setIsWidgetSelectorOpen] = useState(false);
  // Initial viewport center matches the initial canvas focus in WorkspaceCanvas.
  const [viewportCenter, setViewportCenter] = useState<{ x: number; y: number } | null>({ x: 500, y: 400 });

  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const focusedWidgetId = useWorkspaceStore((state) => state.focusedWidgetId);
  const isLoading = useWorkspaceStore((state) => state.isLoading);

  const loadWorkspaces = useWorkspaceStore((state) => state.loadWorkspaces);
  const createWorkspace = useWorkspaceStore((state) => state.createWorkspace);
  const deleteWorkspace = useWorkspaceStore((state) => state.deleteWorkspace);
  const togglePin = useWorkspaceStore((state) => state.togglePin);
  const renameWorkspace = useWorkspaceStore((state) => state.renameWorkspace);
  const setActiveWorkspace = useWorkspaceStore((state) => state.setActiveWorkspace);
  const addWidget = useWorkspaceStore((state) => state.addWidget);
  const applyAIOperation = useWorkspaceStore((state) => state.applyAIOperation);
  const restoreWidget = useWorkspaceStore((state) => state.restoreWidget);

  // Estado para el Toast de Undo (Soft-Delete)
  const [undoToast, setUndoToast] = useState<{
    message: string;
    widgetIds: string[];
  } | null>(null);

  const dismissToast = useCallback(() => setUndoToast(null), []);

  // 1. CARGA INICIAL
  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  // 2. FUNCIÓN PARA EL BOTÓN "NEW SPACE"
  const handleCreateWorkspace = async () => {
    await createWorkspace('Untitled Space');
  };

  // 3. FUNCIÓN PARA EL BOTÓN DE BORRAR WORKSPACE
  const handleDeleteWorkspace = async (workspaceId: string) => {
    setWorkspaceToDelete(null);
    await deleteWorkspace(workspaceId);
  };

  // 4. FUNCIÓN PARA AÑADIR WIDGETS
  const handleAddWidget = async (widgetType: string) => {
    setIsWidgetSelectorOpen(false);
    await addWidget(widgetType, viewportCenter ?? undefined);
  };

  if (isLoading) {
    return <div className="h-screen w-screen flex items-center justify-center bg-transparent text-slate-500 font-medium">Launching TaskFlow...</div>;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden transition-colors duration-300 bg-transparent font-sans">
      <TitleBar
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        onAddWidget={() => setIsWidgetSelectorOpen(true)}
      />

      <div className="relative w-full h-full pt-0">
        <AnimatePresence mode="wait">
          {isSidebarOpen && (
            <Sidebar
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onSelectWorkspace={setActiveWorkspace}
              onCreateWorkspace={handleCreateWorkspace}
              onTogglePin={togglePin}
              onRenameWorkspace={renameWorkspace}
              // Cambiamos el nombre de la prop para indicar que es una "petición" de borrado
              onDeleteRequest={setWorkspaceToDelete}
            />
          )}
        </AnimatePresence>

        <main className="absolute inset-0 w-full h-full overflow-hidden z-10">
          <WorkspaceView onViewportCenterChange={setViewportCenter} />
        </main>

        <AIInputBar 
          isSidebarOpen={isSidebarOpen} 
          onSubmit={async (text) => {
            console.log("Comando de IA:", text);
            if (!activeWorkspaceId) {
              console.error("No hay workspace activo para inyectar comandos IA.");
              return { unrecognizedMessage: UNRECOGNIZED_AI_INTENT_MESSAGE };
            }
            try {
              const res = await fetch('http://localhost:8000/api/ai_input', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  prompt: text,
                  workspace_id: activeWorkspaceId,
                  focused_widget_id: focusedWidgetId,
                  viewport_center: viewportCenter,
                })
              });
              const data = await res.json();
              console.log("AI Response:", data);
              const hasMutations = Array.isArray(data.mutations) && data.mutations.length > 0;

              if (data.status === 'success' && hasMutations) {
                // Actualización Optimista de la UI iterando sobre el array de mutaciones
                const deletedIds: string[] = [];
                let isBulkDelete = false;

                data.mutations.forEach((mut: any) => {
                  applyAIOperation(mut.operation, mut.widget_id, mut.patch);
                  
                  if (mut.operation === 'DELETE' || mut.operation === 'ARCHIVE') {
                    deletedIds.push(mut.widget_id);
                  } else if (mut.operation === 'BULK_DELETE' || mut.operation === 'BULK_ARCHIVE') {
                    isBulkDelete = true;
                  }
                });

                // Mostrar toast de Undo agrupado si hubo borrados
                if (isBulkDelete) {
                  setUndoToast({
                    message: 'Widgets eliminados',
                    widgetIds: [], // Bulk: reload completo en caso de restore
                  });
                } else if (deletedIds.length > 0) {
                  setUndoToast({
                    message: deletedIds.length > 1 ? 'Widgets eliminados' : 'Widget eliminado',
                    widgetIds: deletedIds,
                  });
                }
                return;
              }

              if (data.status === 'error' || !hasMutations) {
                console.error("AI Error:", data.error_message);
                return { unrecognizedMessage: data.error_message || UNRECOGNIZED_AI_INTENT_MESSAGE };
              }
            } catch (err) {
              console.error("Failed to connect to AI backend:", err);
              return { unrecognizedMessage: UNRECOGNIZED_AI_INTENT_MESSAGE };
            }
          }} 
        />
      </div>

      {/* --- MODAL GLOBAL DE CONFIRMACIÓN --- */}
      <AlertModal
        isOpen={!!workspaceToDelete}
        onClose={() => setWorkspaceToDelete(null)}
        onConfirm={() => handleDeleteWorkspace(workspaceToDelete!)}
        title="Delete space?"
        description="This action will permanently delete the space and all its widgets. This cannot be undone."
        confirmLabel="Delete space"
        variant="danger"
        Icon={Trash2}
      />
      {/* --- MENÚ DE SELECCIÓN DE WIDGETS --- */}
      <WidgetSelectorModal
        isOpen={isWidgetSelectorOpen}
        onClose={() => setIsWidgetSelectorOpen(false)}
        onSelect={handleAddWidget}
      />

      {/* --- TOAST DE UNDO (SOFT DELETE) --- */}
      <AnimatePresence>
        {undoToast && (
          <UndoToast
            isSidebarOpen={isSidebarOpen}
            message={undoToast.message}
            onUndo={async () => {
              // Restaurar cada widget borrado
              for (const id of undoToast.widgetIds) {
                await restoreWidget(id);
              }
              // Si fue BULK y no tenemos IDs, reload completo
              if (undoToast.widgetIds.length === 0) {
                await loadWorkspaces();
              }
              setUndoToast(null);
            }}
            onDismiss={dismissToast}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
