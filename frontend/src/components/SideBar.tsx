import React, { useState, useEffect } from 'react';
import { Plus, Settings, MoreHorizontal, Pin, Pencil, Trash2, ChevronRight } from 'lucide-react';

// Datos mockeados
const MOCK_WORKSPACES = [
  { id: 1, name: 'Personal Study'},
  { id: 2, name: 'Software Project'},
  { id: 3, name: 'Trip to Tokyo'},
];

export const Sidebar = () => {
  const [activeId, setActiveId] = useState<number>(2);
  const [menuOpenId, setMenuOpenId] = useState<number | null>(null);

  // Escucha cualquier clic en la ventana para cerrar el menú.
  useEffect(() => {
    const handleGlobalClick = () => {
      // Si hay un menú abierto, lo cerramos incondicionalmente al clicar en cualquier sitio
      if (menuOpenId !== null) {
        setMenuOpenId(null);
      }
    };

    // Solo añadimos el evento si hay un menú abierto para ahorrar recursos
    if (menuOpenId !== null) {
      document.addEventListener('click', handleGlobalClick);
    }

    return () => document.removeEventListener('click', handleGlobalClick);
  }, [menuOpenId]);

  const handleToggleMenu = (e: React.MouseEvent, id: number) => {
    // IMPORTANTE: Detenemos la propagación para que este clic NO llegue al listener del document
    // y no cierre el menú inmediatamente después de abrirlo.
    e.stopPropagation(); 
    setMenuOpenId(menuOpenId === id ? null : id);
  };

  return (
    <aside 
      className="
        group/sidebar w-64 h-full flex flex-col pt-12 z-[60] select-none
        bg-gradient-to-b from-white/60 to-white/30 
        backdrop-blur-3xl 
        border-r border-white/40 
        shadow-[4px_0_24px_rgba(0,0,0,0.02)]
      "
    >
      
      {/* 1. HEADER */}
      <div className="px-6 py-5 flex items-center justify-between">
        <h2 className="text-[10px] font-black tracking-[0.25em] text-gray-400/80 uppercase">
          TaskFlow
        </h2>
      </div>

      {/* 2. MAIN ACTION */}
      <div className="px-4 mb-8">
        <button className="
          relative w-full flex items-center gap-3 px-3 py-3 
          bg-white/50 hover:bg-white/80 
          border border-white/60 hover:border-white
          shadow-sm hover:shadow-md 
          rounded-2xl transition-all duration-300 ease-out group
        ">
          <div className="
            flex items-center justify-center w-8 h-8 rounded-xl 
            bg-gradient-to-br from-gray-800 to-black 
            shadow-inner group-hover:scale-105 transition-transform duration-300
          ">
            <Plus size={16} className="text-white" strokeWidth={3} />
          </div>
          <div className="flex flex-col items-start">
            <span className="text-[13px] font-bold text-gray-800">New Space</span>
            <span className="text-[10px] text-gray-500 font-medium">Create workspace</span>
          </div>
        </button>
      </div>

      {/* 3. LISTA DE WORKSPACES */}
      <div className="flex-1 px-3 space-y-1 overflow-y-auto no-scrollbar">
        <p className="px-4 text-[10px] font-bold text-gray-400 uppercase mb-2 tracking-wider">
          My Spaces
        </p>
        
        {MOCK_WORKSPACES.map((ws) => {
          const isActive = activeId === ws.id;
          const isMenuOpen = menuOpenId === ws.id;

          return (
            <div 
              key={ws.id}
              onClick={() => setActiveId(ws.id)}
              className={`
                relative flex items-center justify-between px-4 py-3 rounded-xl cursor-pointer 
                transition-all duration-300 group
                ${isActive || isMenuOpen
                  ? 'bg-white/60 shadow-sm ring-1 ring-white/50' 
                  : 'hover:bg-white/30'
                }
              `}
            >
              <div className="flex items-center gap-3">
                {/* Indicador de estado */}
                <div className={`
                  w-1.5 h-1.5 rounded-full transition-all duration-300
                  ${isActive ? 'bg-gray-800 scale-100' : 'bg-transparent scale-0'}
                `} />

                <span className={`
                  text-[13px] transition-colors duration-200
                  ${isActive 
                    ? 'text-gray-900 font-semibold' 
                    : 'text-gray-600 font-medium group-hover:text-gray-800 group-hover:translate-x-1 transition-transform'
                  }
                `}>
                  {ws.name}
                </span>
              </div>

              {/* Botón de 3 Puntos (Trigger) */}
              <button 
                onClick={(e) => handleToggleMenu(e, ws.id)}
                className={`
                  p-1 rounded-md transition-all duration-200 z-10
                  ${isMenuOpen ? 'bg-gray-200/50 text-gray-800 opacity-100' : 'text-gray-400 opacity-0 group-hover:opacity-100 hover:bg-white/50 hover:text-gray-600'}
                `}
              >
                <MoreHorizontal size={16} />
              </button>

              {/* MENU FLOTANTE (Dropdown) */}
              {isMenuOpen && (
                <div 
                  // Añadimos stopPropagation aquí si NO quieres que se cierre al clicar DENTRO del menú blanco
                  // Pero como queremos que al pulsar una opción se cierre, lo dejamos sin stopPropagation
                  className="
                    absolute right-2 top-8 z-[70] w-36 
                    bg-white/90 backdrop-blur-xl 
                    border border-white/40 shadow-xl 
                    rounded-xl overflow-hidden p-1
                    animate-in fade-in zoom-in-95 duration-100
                    origin-top-right
                  "
                >
                  <MenuAction icon={<Pin size={13} />} label="Pin Space" />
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
        <button className="
          w-full flex items-center gap-3 px-4 py-3 rounded-xl 
          hover:bg-white/40 text-gray-500 hover:text-gray-800 
          transition-all duration-200 group border border-transparent hover:border-white/20
        ">
          <Settings size={16} className="group-hover:rotate-45 transition-transform duration-500" />
          <span className="text-[13px] font-medium">Settings</span>
        </button>
      </div>
      
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </aside>
  );
};

// Componente auxiliar
const MenuAction = ({ icon, label, isDanger = false }: { icon: React.ReactNode, label: string, isDanger?: boolean }) => (
  <button 
    onClick={(e) => {
        // Aquí no hace falta stopPropagation porque queremos que el click suba 
        // al document y active el handleGlobalClick para cerrar el menú automáticamente tras la acción.
        console.log(`Action: ${label}`);
    }}
    className={`
      w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium transition-colors
      ${isDanger 
        ? 'text-red-500 hover:bg-red-50' 
        : 'text-gray-700 hover:bg-black/5'
      }
    `}
  >
    {icon}
    <span>{label}</span>
  </button>
);