import React, { useEffect, useState } from 'react';
import { Plus, Settings, MoreHorizontal, Pin, Pencil, Trash2, House } from 'lucide-react';
import { motion } from 'framer-motion'; // Importamos motion
import type { Workspace } from '../../types/workspace';

// Props para controlar la selección de workspaces
interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace?: () => void;
  onOpenSettings?: () => void;
  onGoHome?: () => void;
  onTogglePin?: (id: string, currentPinStatus: boolean) => void;
  onRenameWorkspace?: (id: string, newName: string) => void;
  onDeleteRequest?: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onOpenSettings,
  onGoHome,
  onTogglePin,
  onRenameWorkspace,
  onDeleteRequest,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  // Estados para el RENAME
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  // Función auxiliar para guardar y salir del modo edición
  const handleSaveRename = (id: string) => {
    if (editValue.trim() && onRenameWorkspace) {
      onRenameWorkspace(id, editValue.trim());
    }
    setEditingId(null);
  };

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
      style={{
        WebkitBackdropFilter: 'blur(var(--app-glass-blur, 20px))',
        backdropFilter: 'blur(var(--app-glass-blur, 20px))',
        background: 'linear-gradient(to bottom, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.9), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.6))',
        borderRightColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)',
      }}
      className="
        /* CAMBIO CLAVE: De relative a absolute */
        absolute top-0 left-0 h-full w-64 
        flex flex-col pt-12 z-[60] select-none
        border-r shadow-[4px_0_24px_rgba(0,0,0,0.02)]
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
          className="relative w-full flex items-center gap-3 px-3 py-3 border shadow-sm hover:shadow-md rounded-2xl transition-all duration-300 ease-out group hover:brightness-105"
          style={{
            background: 'var(--surface-2)',
            borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.28)',
          }}
        >
          <div
            className="flex items-center justify-center w-8 h-8 rounded-xl shadow-inner group-hover:scale-105 transition-transform duration-300"
            style={{
              background: 'linear-gradient(135deg, rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.9), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.92))',
            }}
          >
            <Plus size={16} className="text-[var(--accent-foreground)]" strokeWidth={3} />
          </div>
          <div className="flex flex-col items-start">
            <span className="text-[13px] font-bold text-[var(--text-primary)]">New Space</span>
            <span className="text-[10px] text-[var(--text-secondary)] font-medium">Create workspace</span>
          </div>
        </button>
      </div>

      {/* 3. LISTA DE WORKSPACES */}
      <div className="flex-1 px-3 space-y-1 overflow-y-auto no-scrollbar">
        <button
          type="button"
          onClick={onGoHome}
          className="mb-4 flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-all duration-300 hover:bg-[var(--surface-1)]"
        >
          <div
            className="flex h-8 w-8 items-center justify-center rounded-xl"
            style={{ background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)' }}
          >
            <House size={14} className="text-[var(--text-primary)]" />
          </div>
          <div>
            <p className="text-[13px] font-semibold text-[var(--text-primary)]">Home</p>
            <p className="text-[10px] font-medium text-[var(--text-secondary)]">Launcher and recent spaces</p>
          </div>
        </button>

        <p className="px-4 text-[10px] font-bold text-[var(--text-secondary)] uppercase mb-2 tracking-wider">My Spaces</p>

        {workspaces.map((ws) => {
          const isActive = activeWorkspaceId === ws.id;
          const isMenuOpen = menuOpenId === ws.id;
          return (
            <div
              key={ws.id}
              onClick={() => onSelectWorkspace(ws.id)}
              className="relative flex items-center justify-between px-4 py-3 rounded-xl cursor-pointer transition-all duration-300 group hover:bg-[var(--surface-1)]"
              style={isActive || isMenuOpen
                ? {
                  background: 'var(--surface-2)',
                  boxShadow: 'inset 0 0 0 1px rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.34)',
                }
                : undefined}
            >
              <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                {/* El puntito indicador de activo */}
                <div
                  className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-all duration-300 ${isActive ? 'scale-100' : 'bg-transparent scale-0'}`}
                  style={isActive ? { background: 'rgb(var(--accent-r),var(--accent-g),var(--accent-b))' } : undefined}
                />

                <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                  {/* EL NUEVO ICONO DE PINEADO */}
                  {ws.is_pinned && (
                    <Pin
                      size={12}
                      className="text-[var(--text-secondary)] fill-current opacity-70 flex-shrink-0 -rotate-45"
                    />
                  )}

                  {/* RENDERIZADO CONDICIONAL: Input o Texto */}
                  {editingId === ws.id ? (
                    <input
                      autoFocus
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onBlur={() => handleSaveRename(ws.id)} // Guarda al hacer clic fuera
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveRename(ws.id); // Guarda con Enter
                        if (e.key === 'Escape') setEditingId(null); // Cancela con Escape
                      }}
                      onClick={(e) => e.stopPropagation()} // Evita que se cambie de workspace al hacer clic en el input
                      className="text-[13px] bg-transparent outline-none border-b text-[var(--text-primary)] font-semibold w-full ml-1 px-1"
                      style={{ borderBottomColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.46)' }}
                    />
                  ) : (
                    <div className="min-w-0 overflow-hidden pr-1">
                      <span
                        className={`block text-[13px] truncate transition-colors duration-200 ${isActive ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-secondary)] font-medium group-hover:text-[var(--text-primary)] group-hover:translate-x-1 transition-transform'}`}
                      >
                        {ws.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <button
                onClick={(e) => handleToggleMenu(e, ws.id)}
                className={`p-1 rounded-md transition-all duration-200 z-10 ${isMenuOpen ? 'text-[var(--text-primary)] opacity-100' : 'text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)] hover:bg-[var(--surface-1)]'}`}
                style={isMenuOpen ? { background: 'var(--surface-1)' } : undefined}
              >
                <MoreHorizontal size={16} />
              </button>
              {isMenuOpen && (
                <div
                  className="absolute right-2 top-8 z-[70] w-36 backdrop-blur-xl border shadow-xl rounded-xl overflow-hidden p-1 animate-in fade-in zoom-in-95 duration-100 origin-top-right"
                  style={{
                    background: 'var(--surface-3)',
                    borderColor: 'var(--surface-border)',
                  }}
                >

                  {/* 1. PIN SPACE */}
                  <MenuAction
                    icon={<Pin size={13} className={ws.is_pinned ? "fill-current" : ""} />}
                    label={ws.is_pinned ? "Unpin Space" : "Pin Space"}
                    onClick={() => {
                      onTogglePin?.(ws.id, ws.is_pinned || false);
                      setMenuOpenId(null);
                    }}
                  />

                  {/* 2. RENAME */}
                  <MenuAction
                    icon={<Pencil size={13} />}
                    label="Rename"
                    onClick={() => {
                      setEditingId(ws.id);       // Activamos el modo edición
                      setEditValue(ws.name);     // Rellenamos el input
                      setMenuOpenId(null);       // Cerramos el menú
                    }}
                  />

                  <div className="h-px my-1" style={{ background: 'var(--surface-border)' }} />

                  {/* 3. DELETE */}
                  <MenuAction
                    icon={<Trash2 size={13} />}
                    label="Delete"
                    isDanger
                    onClick={() => {
                      onDeleteRequest?.(ws.id); // Avisamos al MainLayout que queremos eliminar este workspace
                      setMenuOpenId(null);
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 4. FOOTER */}
      <div className="p-4 mt-auto">
        <button
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all duration-200 group border border-transparent hover:bg-[var(--surface-1)]"
          onClick={onOpenSettings}
        >
          <Settings size={16} className="group-hover:rotate-45 transition-transform duration-500" />
          <span className="text-[13px] font-medium">Settings</span>
        </button>
      </div>
      <style>{`.no-scrollbar::-webkit-scrollbar { display: none; } .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}</style>
    </motion.aside>
  );
};

const MenuAction = ({ icon, label, isDanger = false, onClick }: any) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${isDanger ? 'text-red-500 hover:bg-red-500/10' : 'text-[var(--text-primary)] hover:bg-[var(--surface-1)]'}`}
  >
    {icon} <span>{label}</span>
  </button>
);
