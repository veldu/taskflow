// Ruta: /frontend/src/components/ui/WidgetContainer.tsx
import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils'; // Asegúrate de tener tu helper o usa templates literales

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
          "flex flex-col h-full rounded-2xl border border-white/40 bg-white/70 backdrop-blur-xl shadow-lg overflow-hidden select-none",
          className
        )}
        {...props}
      >
        {/* HEADER: La zona de arrastre (Drag Handle) */}
        {/* IMPORTANTE: Aquí NO ponemos e.stopPropagation(). Dejamos que el clic suba al motion.div */}
        <div className="drag-handle flex items-center justify-between px-4 py-3 cursor-grab active:cursor-grabbing border-b border-black/5 bg-white/30">
          <div className="flex gap-2 group">
            <button onClick={(e) => { e.stopPropagation(); onClose?.(); }} className="w-3 h-3 rounded-full bg-red-500/80 hover:bg-red-500 shadow-inner" />
            <button onClick={(e) => e.stopPropagation()} className="w-3 h-3 rounded-full bg-yellow-400/80 hover:bg-yellow-400 shadow-inner" />
            <button onClick={(e) => e.stopPropagation()} className="w-3 h-3 rounded-full bg-green-500/80 hover:bg-green-500 shadow-inner" />
          </div>
          <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">{title}</span>
          <div className="w-12" />
        </div>

        {/* CONTENIDO: El interior del Widget */}
        <div 
          className="flex-1 overflow-auto p-4 cursor-default"
          // IMPORTANTE: Aquí SÍ detenemos la propagación. 
          // Si el usuario arrastra una tarjeta del Kanban, no arrastrará la ventana entera.
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    );
  }
);