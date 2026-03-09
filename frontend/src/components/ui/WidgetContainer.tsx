// Ruta: /frontend/src/components/ui/WidgetContainer.tsx
import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils'; 

interface WidgetContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  onClose?: () => void;
}

export const WidgetContainer = forwardRef<HTMLDivElement, WidgetContainerProps>(
  ({ title, children, className, style, onClose, ...props }, ref) => {
    return (
      <div
        ref={ref}
        style={style}
        className={cn(
          /* USANDO EL TEMA: Cambiamos bg-white por rgba(var(--theme-r)...) */
          "flex flex-col h-full rounded-[1.5rem] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)] backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.05)] overflow-hidden select-none",
          className
        )}
        {...props}
      >
        {/* HEADER: Drag Handle con estilo Liquid */}
        <div className="drag-handle flex items-center justify-between px-4 py-3 cursor-grab active:cursor-grabbing border-b border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]">
          <div className="flex gap-1.5 group">
            <button 
                onClick={(e) => { e.stopPropagation(); onClose?.(); }} 
                className="w-3 h-3 rounded-full bg-red-500/80 hover:bg-red-500 transition-colors shadow-sm" 
            />
            {/* Botones decorativos estilo macOS, sutilmente transparentes */}
            <div className="w-3 h-3 rounded-full bg-[var(--text-secondary)] opacity-20" />
            <div className="w-3 h-3 rounded-full bg-[var(--text-secondary)] opacity-20" />
          </div>
          
          <span className="text-[10px] font-black text-[var(--text-secondary)] uppercase tracking-[0.15em] opacity-80">
            {title}
          </span>
          
          {/* Espaciador para equilibrar el título central */}
          <div className="w-12" />
        </div>

        {/* CONTENIDO: Sin fondo para que se vea el cristal */}
        <div 
          className="flex-1 overflow-auto p-4 cursor-default text-[var(--text-primary)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}
        </div>
        
        {/* Sutil brillo superior (como en LiquidContainer) */}
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-40 pointer-events-none" />
      </div>
    );
  }
);

WidgetContainer.displayName = "WidgetContainer";