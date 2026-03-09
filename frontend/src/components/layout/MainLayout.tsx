// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Trash2 } from 'lucide-react'; // Importamos para el modal
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar'; 
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import { AlertModal } from '../ui/AlertModal';
import { WidgetSelectorModal } from '../ui/WidgetSelectorModal';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<string | null>(null);
  const [isWidgetSelectorOpen, setIsWidgetSelectorOpen] = useState(false);

  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const isLoading = useWorkspaceStore((state) => state.isLoading);

  const loadWorkspaces = useWorkspaceStore((state) => state.loadWorkspaces);
  const createWorkspace = useWorkspaceStore((state) => state.createWorkspace);
  const deleteWorkspace = useWorkspaceStore((state) => state.deleteWorkspace);
  const togglePin = useWorkspaceStore((state) => state.togglePin);
  const renameWorkspace = useWorkspaceStore((state) => state.renameWorkspace);
  const setActiveWorkspace = useWorkspaceStore((state) => state.setActiveWorkspace);
  const addWidget = useWorkspaceStore((state) => state.addWidget);

  // 1. CARGA INICIAL
  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  // 2. FUNCIÓN PARA EL BOTÓN "NEW SPACE"
  const handleCreateWorkspace = async () => {
    await createWorkspace('Nuevo Espacio');
  };

  // 3. FUNCIÓN PARA EL BOTÓN DE BORRAR WORKSPACE
  const handleDeleteWorkspace = async (workspaceId: string) => {
    setWorkspaceToDelete(null);
    await deleteWorkspace(workspaceId);
  };

  // 4. FUNCIÓN PARA AÑADIR WIDGETS
  const handleAddWidget = async (widgetType: string) => {
    setIsWidgetSelectorOpen(false);
    await addWidget(widgetType);
  };

  if (isLoading) {
    return <div className="h-screen w-screen flex items-center justify-center bg-slate-100 text-slate-500 font-medium">Iniciando TaskFlow...</div>;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden transition-colors duration-300 bg-slate-100 font-sans">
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
          <WorkspaceView />
        </main>
      </div>

      {/* --- MODAL GLOBAL DE CONFIRMACIÓN --- */}
      <AlertModal
        isOpen={!!workspaceToDelete}
        onClose={() => setWorkspaceToDelete(null)}
        onConfirm={() => handleDeleteWorkspace(workspaceToDelete!)}
        title="¿Eliminar espacio de trabajo?"
        description="Esta acción borrará permanentemente el espacio y todos sus widgets. No se puede deshacer."
        confirmLabel="Eliminar espacio"
        variant="danger"
        Icon={Trash2}
      />
      {/* --- MENÚ DE SELECCIÓN DE WIDGETS --- */}
      <WidgetSelectorModal
        isOpen={isWidgetSelectorOpen}
        onClose={() => setIsWidgetSelectorOpen(false)}
        onSelect={handleAddWidget}
      />
    </div>
  );
};