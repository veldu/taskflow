import { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar'; 
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import type { Workspace } from '../../types/workspace';

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  
  // Estados reales controlados por el Backend
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // 1. CARGA INICIAL Y CREACIÓN AUTOMÁTICA
  useEffect(() => {
    const initializeWorkspaces = async () => {
      try {
        const res = await fetch('http://localhost:8000/api/workspaces/');
        
        // --- LA PROTECCIÓN VITAL ---
        if (!res.ok) {
          throw new Error(`El backend devolvió un error ${res.status}. ¿Está encendido FastAPI?`);
        }
        
        const data = await res.json();

        // Validamos explícitamente que data sea un Array antes de hacer nada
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
        // Evitamos que pete la UI dejando un array vacío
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

    // A) Optimistic UI: Actualizamos y reordenamos al instante en React
    setWorkspaces((prev) => {
      const updated = prev.map(ws => 
        ws.id === workspaceId ? { ...ws, is_pinned: newPinStatus } : ws
      );
      // Re-ordenamos: Pineados primero, luego por fecha (emulando lo que hace el backend)
      return updated.sort((a, b) => {
        if (a.is_pinned === b.is_pinned) return 0;
        return a.is_pinned ? -1 : 1;
      });
    });

    // B) Petición al Backend (PATCH)
    try {
      const res = await fetch(`http://localhost:8000/api/workspaces/${workspaceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: newPinStatus })
      });
      
      if (!res.ok) throw new Error("Fallo al actualizar el pin en la BD");
    } catch (error) {
      console.error("Error al pinear:", error);
      // Si falla, en el futuro haríamos un rollback visual aquí
    }
  };
  // 4. FUNCIÓN PARA RENOMBRAR WORKSPACE
  const handleRenameWorkspace = async (workspaceId: string, newName: string) => {
    if (!newName.trim()) return; // Evitamos nombres vacíos

    // A) Optimistic UI: Actualizamos el nombre al instante
    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === workspaceId ? { ...ws, name: newName } : ws))
    );

    // B) Mutación en SQLite (Fire and Forget)
    try {
      const res = await fetch(`http://localhost:8000/api/workspaces/${workspaceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }) // Solo enviamos el nombre
      });
      
      if (!res.ok) throw new Error("Fallo al renombrar en la BD");
    } catch (error) {
      console.error("Error al renombrar:", error);
    }
  };

  if (isLoading) {
    return <div className="h-screen w-screen flex items-center justify-center bg-slate-100 text-slate-500 font-medium">Iniciando TaskFlow...</div>;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden transition-colors duration-300 bg-slate-100">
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
            />
          )}
        </AnimatePresence>

        <main className="absolute inset-0 w-full h-full overflow-hidden">
          {activeWorkspaceId && <WorkspaceView workspaceId={activeWorkspaceId} />}
        </main>
      </div>
    </div>
  );
};