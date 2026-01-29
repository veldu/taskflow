import React, { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { WorkspaceCanvas } from '../../features/workspace/WorkspaceCanvas';
import { TitleBar } from './TitleBar';
import { Sidebar } from './SideBar';

export const MainLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-apple-gray">
      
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
            <Sidebar onClose={() => setIsSidebarOpen(false)} />
          )}
        </AnimatePresence>

        {/* 3. Main Canvas (Z-Index 0) - Ocupa SIEMPRE toda la pantalla */}
        <main className="absolute inset-0 w-full h-full overflow-hidden">
           <WorkspaceCanvas>
              {/* Widget de ejemplo */}
              <div className="absolute top-[1900px] left-[1900px] w-80 h-48 bg-white/80 rounded-3xl shadow-2xl border border-white/40 p-6 backdrop-blur-xl">
                <h3 className="font-bold text-gray-800">Canvas Infinito</h3>
                <p className="text-gray-500 text-xs mt-2">
                   Ahora el Sidebar flota sobre mí. Arrástrame por debajo del cristal.
                </p>
              </div>
           </WorkspaceCanvas>
        </main>
      </div>
    </div>
  );
};