import React from "react";
import { PanelLeft } from "lucide-react";
import { LiquidContainer } from "../ui/LiquidContainer";

interface TitleBarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({ isSidebarOpen, onToggleSidebar }) => {
  return (
    <header 
      className="fixed top-0 left-0 right-0 h-[52px] flex items-center justify-between px-4 z-[100] select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* 1. IZQUIERDA: Espacio Semáforo */}
      <div className="w-[70px] h-full shrink-0" />
      
      {/* 2. CENTRO: Título */}
      <div className="absolute left-1/2 top-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        <span className="text-[10px] font-bold text-black/30 tracking-[0.2em] uppercase mix-blend-overlay">
          TaskFlow
        </span>
      </div>

      {/* 3. DERECHA: Botón Toggle (Sin Tooltip) */}
      <div 
        className="flex items-center gap-3"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <LiquidContainer
          as="button"
          isInteractive
          onClick={onToggleSidebar}
          className={`
            flex items-center justify-center w-8 h-8 rounded-full 
            transition-colors duration-300
            ${isSidebarOpen ? 'text-gray-700' : 'text-gray-400'}
          `}
        >
          <PanelLeft size={14} strokeWidth={2} />
        </LiquidContainer>
      </div>
    </header>
  );
};