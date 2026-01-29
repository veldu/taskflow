import React from "react";

export const TitleBar = () => {
  return (
    <header 
      className="fixed top-0 left-0 right-0 h-10 flex items-center bg-transparent z-[100] select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Espacio reservado para los botones de control de macOS */}
      <div className="w-20 h-full shrink-0" />
      
      {/* Título Central */}
      <div className="flex-1 h-full flex items-center justify-center pointer-events-none">
        <span className="text-[10px] font-bold text-black/20 tracking-[0.2em] uppercase">
          TaskFlow — <span className="font-medium opacity-60">Personal Workspace</span>
        </span>
      </div>

      {/* Zona Derecha: Aquí podrías poner botones de "Compartir" o "Sync"
          IMPORTANTE: Cualquier botón aquí debe tener no-drag
      */}
      <div 
        className="w-20 h-full flex items-center justify-end px-4 gap-4" 
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {/* Espacio para futuros iconos de estado de la IA (un puntito verde de "Local Model Ready") */}
        <div className="w-2 h-2 rounded-full bg-green-500/50 shadow-[0_0_8px_rgba(34,197,94,0.4)]" />
      </div>
    </header>
  );
};