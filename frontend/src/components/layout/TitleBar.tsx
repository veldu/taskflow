// Ruta: /frontend/src/components/layout/TitleBar.tsx

import React, { useState } from "react";
// 1. Añadimos 'Plus' a los iconos importados
import { PanelLeft, Palette, Plus } from "lucide-react"; 
import { LiquidContainer } from "../ui/LiquidContainer";
import { AnimatePresence, motion } from "framer-motion";
import { ThemePicker } from "../ui/ThemePicker";

interface TitleBarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  // 2. Añadimos la función para abrir el menú de widgets
  onAddWidget: () => void; 
}

export const TitleBar: React.FC<TitleBarProps> = ({ isSidebarOpen, onToggleSidebar, onAddWidget }) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  return (
    <>
      <header 
        className="fixed top-0 left-0 right-0 h-[52px] flex items-center justify-between px-4 z-[100] select-none"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        {/* 1. IZQUIERDA: Espacio Semáforo */}
        <div className="w-[70px] h-full shrink-0" />
        
        {/* 2. CENTRO: Título */}
        <div className="absolute left-1/2 top-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <span className="text-[10px] font-bold text-[var(--text-secondary)] tracking-[0.2em] uppercase mix-blend-overlay">
            TaskFlow
          </span>
        </div>

        {/* 3. DERECHA: Botones */}
        <div 
          className="flex items-center gap-2"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {/* --- A. (NUEVO) BOTÓN AÑADIR WIDGET --- */}
          <LiquidContainer
            as="button"
            isInteractive
            onClick={onAddWidget}
            className="flex items-center justify-center w-8 h-8 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-300"
          >
            <Plus size={16} strokeWidth={2} />
          </LiquidContainer>

          {/* --- B. BOTÓN COLOR PICKER --- */}
          <div className="relative">
            <LiquidContainer
              as="button"
              isInteractive
              onClick={() => setIsPickerOpen(!isPickerOpen)}
              className={`
                flex items-center justify-center w-8 h-8 rounded-full 
                transition-colors duration-300
                ${isPickerOpen ? 'text-[var(--text-primary)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}
              `}
            >
              <Palette size={14} strokeWidth={2} />
            </LiquidContainer>

            {/* Menú Flotante (Popover) */}
            <AnimatePresence>
              {isPickerOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="absolute top-full right-0 mt-3 z-[110] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.8)] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] backdrop-blur-3xl shadow-2xl rounded-xl overflow-hidden"
                >
                  <ThemePicker />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* --- C. BOTÓN SIDEBAR --- */}
          <LiquidContainer
            as="button"
            isInteractive
            onClick={onToggleSidebar}
            className={`
              flex items-center justify-center w-8 h-8 rounded-full 
              transition-colors duration-300
              ${isSidebarOpen ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}
            `}
          >
            <PanelLeft size={14} strokeWidth={2} />
          </LiquidContainer>
        </div>
      </header>

      {/* Overlay invisible */}
      {isPickerOpen && (
        <div 
          className="fixed inset-0 z-[90] bg-transparent"
          onClick={() => setIsPickerOpen(false)}
        />
      )}
    </>
  );
};