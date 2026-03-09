import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';

interface WidgetContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  onClose?: () => void;
  // Props inyectadas por React-Grid-Layout
  onMouseDown?: React.MouseEventHandler;
  onMouseUp?: React.MouseEventHandler;
  onTouchEnd?: React.TouchEventHandler;
}

export const WidgetContainer = forwardRef<HTMLDivElement, WidgetContainerProps>(
  ({ title, children, className, style, onClose, onMouseDown, onMouseUp, onTouchEnd, ...props }, ref) => {
    return (
      <div
        ref={ref}
        style={style}
        className={cn(
          "flex flex-col rounded-2xl border border-white/40 bg-white/70 backdrop-blur-xl shadow-lg overflow-hidden select-none",
          className
        )}
        // IMPORTANTE: Detenemos el drag del WorkspaceCanvas al tocar el widget
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={onMouseDown}
        onMouseUp={onMouseUp}
        onTouchEnd={onTouchEnd}
        {...props}
      >
        {/* HEADER: La zona de arrastre del Widget */}
        <div className="drag-handle flex items-center justify-between px-4 py-3 cursor-grab active:cursor-grabbing border-b border-black/5 bg-white/30">
          <div className="flex gap-2 group" onMouseDown={(e) => e.stopPropagation()}>
            <button onClick={onClose} className="w-3 h-3 rounded-full bg-red-500/80 hover:bg-red-500 shadow-inner" />
            <button className="w-3 h-3 rounded-full bg-yellow-400/80 hover:bg-yellow-400 shadow-inner" />
            <button className="w-3 h-3 rounded-full bg-green-500/80 hover:bg-green-500 shadow-inner" />
          </div>
          <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">{title}</span>
          <div className="w-12" /> {/* Spacer */}
        </div>

        {/* CONTENIDO: Aquí va el Widget real (Kanban, etc.) */}
        <div 
          className="flex-1 overflow-auto p-4 cursor-default"
          // Evitamos que el drag de la GRID se active al interactuar con el contenido
          onMouseDown={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    );
  }
);