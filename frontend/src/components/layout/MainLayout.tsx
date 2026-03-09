import { useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { WorkspaceCanvas } from '../../features/workspace/WorkspaceCanvas';
import { SmartGrid } from '../../features/workspace/SmatGrid';
import { TitleBar } from './TitleBar';
import { Sidebar } from './SideBar';
import type { Workspace } from '../../types/workspace';
import type { WidgetInstance } from '../../types/widget';

type GridLayoutItem = { i: string; x: number; y: number; w: number; h: number };

const SAMPLE_WIDGETS: WidgetInstance[] = [
  { id: 'w-1', title: 'Kanban', type: 'kanban', defaultSize: 'LARGE' },
  { id: 'w-2', title: 'Notes', type: 'notes', defaultSize: 'MEDIUM' },
];

const INITIAL_SPACES: Workspace[] = [
  { id: 'ws-1', name: 'Personal Study', widgets: SAMPLE_WIDGETS },
  { id: 'ws-2', name: 'Software Project', widgets: [] },
  { id: 'ws-3', name: 'Trip to Tokyo', widgets: [] },
];

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(INITIAL_SPACES);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(INITIAL_SPACES[0].id);

  const activeWorkspace = useMemo(
    () => workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0],
    [workspaces, activeWorkspaceId]
  );

  const handleWorkspaceLayoutChange = (newLayout: GridLayoutItem[]) => {
    setWorkspaces((prev) =>
      prev.map((ws) => {
        if (ws.id !== activeWorkspaceId) return ws;
        const widgets = ws.widgets.map((w) => {
          const item = newLayout.find((l) => l.i === w.id);
          if (!item) return w;
          return {
            ...w,
            layout: { x: item.x, y: item.y, w: item.w, h: item.h },
          };
        });
        return { ...ws, widgets };
      })
    );
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden transition-colors duration-300 bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),var(--bg-opacity))]">
      
      {/* 1. TitleBar (Z-Index 100) */}
      <TitleBar 
        isSidebarOpen={isSidebarOpen} 
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} 
      />
      
      {/* Contenedor del contenido */}
      <div className="relative w-full h-full pt-0">
        
        {/* 2. Sidebar (Z-Index 60) - Ahora flota encima del canvas */}
        <AnimatePresence mode="wait">
          {isSidebarOpen && (
            <Sidebar
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onSelectWorkspace={setActiveWorkspaceId}
            />
          )}
        </AnimatePresence>

        {/* 3. Main Canvas (Z-Index 0) - Ocupa SIEMPRE toda la pantalla */}
        <main className="absolute inset-0 w-full h-full overflow-hidden">
          <WorkspaceCanvas>
            <SmartGrid widgets={activeWorkspace.widgets} onLayoutChange={handleWorkspaceLayoutChange} />
          </WorkspaceCanvas>
        </main>
      </div>
    </div>
  );
};