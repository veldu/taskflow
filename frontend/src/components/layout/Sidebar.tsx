import React, { useEffect, useState } from 'react';
import { Plus, Settings, MoreHorizontal, Pin, Pencil, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion'; // Importamos motion
import type { Workspace } from '../../types/workspace';

// Props para controlar la selección de workspaces
interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace?: () => void;
  onTogglePin?: (id: string, currentPinStatus: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onTogglePin,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  // Listener para cerrar menú contextual
  useEffect(() => {
    const handleGlobalClick = () => {
      if (menuOpenId !== null) setMenuOpenId(null);
    };
    if (menuOpenId !== null) document.addEventListener('click', handleGlobalClick);
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [menuOpenId]);

  const handleToggleMenu = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setMenuOpenId(menuOpenId === id ? null : id);
  };

  return (
    <motion.aside
      initial={{ x: -260, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -260, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      className="
        /* CAMBIO CLAVE: De relative a absolute */
        absolute top-0 left-0 h-full w-64 
        flex flex-col pt-12 z-[60] select-none
        
        /* Mantenemos el estilo Liquid Glass */
        bg-gradient-to-b from-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6)] to-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] 
        backdrop-blur-3xl 
        border-r border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] 
        shadow-[4px_0_24px_rgba(0,0,0,0.02)]
      "
    >
      {/* 1. HEADER */}
      <div className="px-6 py-5 flex items-center justify-between">
        <h2 className="text-[10px] font-black tracking-[0.25em] text-[var(--text-secondary)] uppercase">
          TaskFlow
        </h2>
      </div>

      {/* 2. MAIN ACTION */}
      <div className="px-4 mb-8">
        <button
          onClick={onCreateWorkspace}
          className="relative w-full flex items-center gap-3 px-3 py-3 bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.5)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.8)] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6)] hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),1)] shadow-sm hover:shadow-md rounded-2xl transition-all duration-300 ease-out group"
        >
          <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-gray-800 to-black shadow-inner group-hover:scale-105 transition-transform duration-300">
            <Plus size={16} className="text-white" strokeWidth={3} />
          </div>
          <div className="flex flex-col items-start">
            <span className="text-[13px] font-bold text-[var(--text-primary)]">New Space</span>
            <span className="text-[10px] text-[var(--text-secondary)] font-medium">Create workspace</span>
          </div>
        </button>
      </div>

      {/* 3. LISTA DE WORKSPACES */}
      <div className="flex-1 px-3 space-y-1 overflow-y-auto no-scrollbar">
        <p className="px-4 text-[10px] font-bold text-[var(--text-secondary)] uppercase mb-2 tracking-wider">My Spaces</p>

        {workspaces.map((ws) => {
          const isActive = activeWorkspaceId === ws.id;
          const isMenuOpen = menuOpenId === ws.id;
          return (
            <div
              key={ws.id}
              onClick={() => onSelectWorkspace(ws.id)}
              className={`
                relative flex items-center justify-between px-4 py-3 rounded-xl cursor-pointer transition-all duration-300 group
                ${isActive || isMenuOpen ? 'bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6)] shadow-sm ring-1 ring-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.5)]' : 'hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)]'}
              `}
            >
              <div className="flex items-center gap-3 overflow-hidden">
                {/* El puntito indicador de activo */}
                <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-all duration-300 ${isActive ? 'bg-[var(--text-primary)] scale-100' : 'bg-transparent scale-0'}`} />
                
                <div className="flex items-center gap-2 overflow-hidden">
                  {/* EL NUEVO ICONO DE PINEADO */}
                  {ws.is_pinned && (
                    <Pin 
                      size={12} 
                      className="text-[var(--text-secondary)] fill-current opacity-70 flex-shrink-0 -rotate-45" 
                    />
                  )}
                  
                  {/* El nombre del Workspace */}
                  <span className={`text-[13px] truncate transition-colors duration-200 ${isActive ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-secondary)] font-medium group-hover:text-[var(--text-primary)] group-hover:translate-x-1 transition-transform'}`}>
                    {ws.name}
                  </span>
                </div>
              </div>
              <button
                onClick={(e) => handleToggleMenu(e, ws.id)}
                className={`p-1 rounded-md transition-all duration-200 z-10 ${isMenuOpen ? 'bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] text-[var(--text-primary)] opacity-100' : 'text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] hover:text-[var(--text-primary)]'}`}
              >
                <MoreHorizontal size={16} />
              </button>
              {isMenuOpen && (
                <div className="absolute right-2 top-8 z-[70] w-36 bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9)] backdrop-blur-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-right">
                  
                  {/* ACTUALIZADO: Pasamos el evento onClick */}
                  <MenuAction 
                    icon={<Pin size={13} className={ws.is_pinned ? "fill-current" : ""} />} 
                    label={ws.is_pinned ? "Unpin Space" : "Pin Space"} 
                    onClick={() => {
                      onTogglePin?.(ws.id, ws.is_pinned || false);
                      setMenuOpenId(null); // Cerramos el menú tras hacer clic
                    }}
                  />
                  
                  <MenuAction icon={<Pencil size={13} />} label="Rename" />
                  <div className="h-px bg-gray-200/50 my-1" />
                  <MenuAction icon={<Trash2 size={13} />} label="Delete" isDanger />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 4. FOOTER */}
      <div className="p-4 mt-auto">
        <button className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all duration-200 group border border-transparent hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]">
          <Settings size={16} className="group-hover:rotate-45 transition-transform duration-500" />
          <span className="text-[13px] font-medium">Settings</span>
        </button>
      </div>
      <style>{`.no-scrollbar::-webkit-scrollbar { display: none; } .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}</style>
    </motion.aside>
  );
};

const MenuAction = ({ icon, label, isDanger = false, onClick }: any) => (
  <button onClick={onClick} className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${isDanger ? 'text-red-500 hover:bg-red-50' : 'text-[var(--text-primary)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1)]'}`}>
    {icon} <span>{label}</span>
  </button>
);
