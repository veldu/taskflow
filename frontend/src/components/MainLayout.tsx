import React from 'react';
import { WorkspaceCanvas } from '../features/workspace/WorkspaceCanvas';
import { TitleBar } from './TitleBar';
import { Sidebar } from './SideBar';

export const MainLayout = () => {
  return (
    <div className="relative h-screen w-screen flex flex-col overflow-hidden bg-apple-gray">
      {/* 1. La TitleBar siempre arriba y fija */}
      <TitleBar />
      {/* No necesitamos header fijo aquí si queremos pantalla completa inmersiva,
        pero el main debe ocupar todo el alto.
      */}

      <div className="flex flex-1 w-full h-full pt-0">
        {/* Sidebar incorporado */}
        <Sidebar />
      
      <main className="flex-1 relative overflow-hidden">
        
        {/* 1. Capa del Canvas (Fondo Arrastrable) */}
        <WorkspaceCanvas>
            {/* Aquí irán los Widgets generados por la IA en el futuro */}
            
            {/* Widget de prueba temporal */}
            <div className="absolute top-[1900px] left-[1900px] w-80 h-48 bg-white/80 rounded-2xl shadow-xl border border-white/20 p-6 backdrop-blur-xl">
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-3 h-3 rounded-full bg-red-400"></div>
                    <div className="w-3 h-3 rounded-full bg-yellow-400"></div>
                    <div className="w-3 h-3 rounded-full bg-green-400"></div>
                </div>
                <h3 className="font-semibold text-gray-800 text-lg">Prueba de Canvas</h3>
                <p className="text-gray-500 text-sm mt-2">
                   Este widget vive dentro del canvas infinito. Intenta arrastrar el fondo.
                </p>
            </div>
        </WorkspaceCanvas>

        {/* 2. Capa de UI Flotante (Spotlight, Botones, etc.) */}
        {/* pointer-events-none es CRUCIAL para que los clicks pasen al canvas,
            salvo en los elementos interactivos hijos (pointer-events-auto) */}

      </main>
      </div>
    </div>
  );
};