// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2 } from 'lucide-react'; // Importamos para el modal
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar'; 
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import type { Workspace } from '../../types/workspace';
import { AlertModal } from '../ui/AlertModal';

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  
  // Estados reales controlados por el Backend
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Estado para el control del Modal Global de Borrado
  const [workspaceToDelete, setWorkspaceToDelete] = useState<string | null>(null);

  // 1. CARGA INICIAL Y CREACIÓN AUTOMÁTICA
  useEffect(() => {
    const initializeWorkspaces = async () => {
      try {
        const res = await fetch('http://localhost:8000/api/workspaces/');
        
        if (!res.ok) {
          throw new Error(`El backend devolvió un error ${res.status}.`);
        }
        
        const data = await res.json();

        if (Array.isArray(data) && data.length === 0) {
          console.log("Creando workspace por defecto...");
          const createRes = await fetch('http://localhost:8000/api/workspaces/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Espacio de Trabajo' })
          });
          
          if (!createRes.ok) throw new Error("Fallo al crear el workspace inicial");
          
          const newWorkspace = await createRes.json();
          setWorkspaces([newWorkspace]);
          setActiveWorkspaceId(newWorkspace.id);
        } else if (Array.isArray(data)) {
          setWorkspaces(data);
          setActiveWorkspaceId(data[0].id);
        }
      } catch (error) {
        console.error("Error crítico inicializando Workspaces:", error);
        setWorkspaces([]); 
      } finally {
        setIsLoading(false);
      }
    };

    initializeWorkspaces();
  }, []);

  // 2. FUNCIÓN PARA EL BOTÓN "NEW SPACE"
  const handleCreateWorkspace = async () => {
    try {
      const res = await fetch('http://localhost:8000/api/workspaces/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Nuevo Espacio' })
      });
      
      if (!res.ok) throw new Error("Fallo al crear el nuevo espacio");

      const newWorkspace = await res.json();
      setWorkspaces((prev) => [...prev, newWorkspace]);
      setActiveWorkspaceId(newWorkspace.id);
    } catch (error) {
      console.error("Error creando workspace:", error);
    }
  };

  // 3. FUNCIÓN PARA PINEAR/DESPINEAR WORKSPACES
  const handleTogglePin = async (workspaceId: string, currentPinStatus: boolean) => {
    const newPinStatus = !currentPinStatus;

    setWorkspaces((prev) => {
      const updated = prev.map(ws => 
        ws.id === workspaceId ? { ...ws, is_pinned: newPinStatus } : ws
      );
      return updated.sort((a, b) => {
        if (a.is_pinned === b.is_pinned) return 0;
        return a.is_pinned ? -1 : 1;
      });
    });

    try {
      await fetch(`http://localhost:8000/api/workspaces/${workspaceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: newPinStatus })
      });
    } catch (error) {
      console.error("Error al pinear:", error);
    }
  };

  // 4. FUNCIÓN PARA RENOMBRAR WORKSPACE
  const handleRenameWorkspace = async (workspaceId: string, newName: string) => {
    if (!newName.trim()) return;

    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === workspaceId ? { ...ws, name: newName } : ws))
    );

    try {
      await fetch(`http://localhost:8000/api/workspaces/${workspaceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName })
      });
    } catch (error) {
      console.error("Error al renombrar:", error);
    }
  };

  // 5. FUNCIÓN FINAL DE ELIMINACIÓN (Se ejecuta tras confirmar en el modal)
  const handleDeleteWorkspace = async (workspaceId: string) => {
    // Cerramos modal
    setWorkspaceToDelete(null);

    // UI Optimista
    setWorkspaces((prev) => prev.filter((ws) => ws.id !== workspaceId));
    if (activeWorkspaceId === workspaceId) {
      const nextActive = workspaces.find(ws => ws.id !== workspaceId);
      setActiveWorkspaceId(nextActive ? nextActive.id : null);
    }

    try {
      const res = await fetch(`http://localhost:8000/api/workspaces/${workspaceId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error("Error en el servidor al borrar");
    } catch (error) {
      console.error("Error al eliminar:", error);
    }
  };

  if (isLoading) {
    return <div className="h-screen w-screen flex items-center justify-center bg-slate-100 text-slate-500 font-medium">Iniciando TaskFlow...</div>;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden transition-colors duration-300 bg-slate-100 font-sans">
      <TitleBar 
        isSidebarOpen={isSidebarOpen} 
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} 
      />
      
      <div className="relative w-full h-full pt-0">
        <AnimatePresence mode="wait">
          {isSidebarOpen && (
            <Sidebar
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onSelectWorkspace={setActiveWorkspaceId}
              onCreateWorkspace={handleCreateWorkspace}
              onTogglePin={handleTogglePin}
              onRenameWorkspace={handleRenameWorkspace}
              // Cambiamos el nombre de la prop para indicar que es una "petición" de borrado
              onDeleteRequest={setWorkspaceToDelete} 
            />
          )}
        </AnimatePresence>

        <main className="absolute inset-0 w-full h-full overflow-hidden">
          {activeWorkspaceId && <WorkspaceView workspaceId={activeWorkspaceId} />}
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
    </div>
  );
};