import React, { useEffect, useState } from 'react';
import { Plus, MoreHorizontal, Pin, Pencil, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion'; // Importamos motion
import type { Workspace } from '../../types/workspace';

// Props para controlar la selección de workspaces
interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace?: () => void;
  onTogglePin?: (id: string, currentPinStatus: boolean) => void;
  onRenameWorkspace?: (id: string, newName: string) => void;
  onDeleteRequest?: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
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
      transition={{
        x: { type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] },
        opacity: { duration: 0.18, ease: 'easeOut' },
      }}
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
        <h2 className="text-[10px] font-black tracking-[0.18em] text-[var(--text-secondary)] uppercase">
          TaskFlow
        </h2>
      </div>

      {/* 2. MAIN ACTION */}
      <div className="px-4 mb-7">
        <button
          onClick={onCreateWorkspace}
          className="flex h-10 w-full items-center gap-2.5 rounded-full border px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-color)',
          }}
        >
          <Plus size={16} className="text-[var(--text-secondary)]" strokeWidth={2.5} />
          <span>New Space</span>
        </button>
      </div>

      {/* 3. LISTA DE WORKSPACES */}
      <div className="flex-1 px-3 space-y-1 overflow-y-auto no-scrollbar">
        <p className="px-3 text-[10px] font-bold text-[var(--text-secondary)] uppercase mb-2 tracking-[0.14em]">My Spaces</p>

        {workspaces.map((ws) => {
          const isActive = activeWorkspaceId === ws.id;
          const isMenuOpen = menuOpenId === ws.id;
          return (
            <div
              key={ws.id}
              onClick={() => onSelectWorkspace(ws.id)}
              className="relative flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2.5 cursor-pointer transition-colors duration-200 group"
              style={isActive
                ? {
                  background: 'var(--accent-color-transparent)',
                }
                : isMenuOpen
                  ? { background: 'var(--bg-surface-hover)' }
                  : undefined}
            >
              <div className="flex min-w-0 items-center gap-2.5 overflow-hidden">
                <div
                  className="flex h-4 w-4 flex-shrink-0 items-center justify-center"
                  aria-hidden="true"
                >
                  <div
                    className="h-2.5 w-2.5 rounded-full border transition-colors duration-200"
                    style={{
                      borderColor: isActive
                        ? 'var(--accent-color)'
                        : 'color-mix(in srgb, var(--text-secondary) 55%, transparent)',
                      background: isActive ? 'var(--accent-color)' : 'transparent',
                    }}
                  />
                </div>

                <div className="flex min-w-0 items-center gap-2 overflow-hidden">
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
                      className="text-[13px] bg-transparent outline-none border-b text-[var(--text-primary)] font-semibold w-full px-1"
                      style={{ borderBottomColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.46)' }}
                    />
                  ) : (
                    <div className="min-w-0 overflow-hidden pr-1">
                      <span
                        className={`block text-[13px] truncate transition-colors duration-200 ${isActive ? 'text-[var(--accent-color)] font-semibold' : 'text-[var(--text-secondary)] font-medium group-hover:text-[var(--text-primary)]'}`}
                      >
                        {ws.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {ws.is_pinned && (
                  <Pin
                    size={12}
                    className={isActive ? 'text-[var(--accent-color)] fill-current opacity-80 -rotate-45' : 'text-[var(--text-secondary)] fill-current opacity-70 -rotate-45'}
                  />
                )}
              <button
                onClick={(e) => handleToggleMenu(e, ws.id)}
                className={`p-1 rounded-[6px] transition-all duration-200 z-10 ${isMenuOpen ? '' : 'opacity-0 group-hover:opacity-100'} ${isActive ? 'text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'}`}
                style={isMenuOpen ? { background: 'var(--bg-surface)', color: isActive ? 'var(--accent-color)' : 'var(--text-primary)' } : undefined}
              >
                <MoreHorizontal size={16} />
              </button>
              </div>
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

      <style>{`.no-scrollbar::-webkit-scrollbar { display: none; } .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}</style>
    </motion.aside>
  );
};

const MenuAction = ({
  icon,
  label,
  isDanger = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  isDanger?: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${isDanger ? 'text-red-500 hover:bg-red-500/10' : 'text-[var(--text-primary)] hover:bg-[var(--surface-1)]'}`}
  >
    {icon} <span>{label}</span>
  </button>
);
