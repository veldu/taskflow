// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar'; // Asegúrate de tener la "b" minúscula ;)
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import type { Workspace } from '../../types/workspace';

// MOCK: MainLayout solo necesita saber los nombres e IDs para el Sidebar
const INITIAL_SPACES: Workspace[] = [
  { id: 'ws-1', name: 'Personal Study', widgets: [] },
  { id: 'ws-2', name: 'Software Project', widgets: [] },
];

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(INITIAL_SPACES[0].id);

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
              workspaces={INITIAL_SPACES} // Esto también vendrá del backend (GET /workspaces)
              activeWorkspaceId={activeWorkspaceId}
              onSelectWorkspace={setActiveWorkspaceId}
            />
          )}
        </AnimatePresence>

        <main className="absolute inset-0 w-full h-full overflow-hidden">
          {/* Aquí inyectamos el componente inteligente, pasándole el ID */}
          <WorkspaceView workspaceId={activeWorkspaceId} />
        </main>
      </div>
    </div>
  );
};