// Ruta: /frontend/src/components/ui/WidgetSelectorModal.tsx

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LiquidContainer } from './LiquidContainer';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';

interface WidgetSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (widgetType: string) => void;
}

export const WidgetSelectorModal: React.FC<WidgetSelectorModalProps> = ({ isOpen, onClose, onSelect }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-6">
          {/* Overlay que cierra al hacer clic */}
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/20 backdrop-blur-sm" 
          />
          
          <LiquidContainer
            as="section"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-3xl max-h-[80vh] flex flex-col p-6 rounded-[2rem] shadow-2xl !bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)]"
          >
            {/* Cabecera del menú */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-[var(--text-primary)]">Añadir Widget</h2>
              <p className="text-[14px] text-[var(--text-secondary)] mt-1">
                Selecciona una herramienta para añadirla a tu espacio de trabajo.
              </p>
            </div>

            {/* Grid scrolleable de Widgets */}
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-4">
              {WIDGET_CATALOG.map((widget) => {
                const Icon = widget.icon;
                return (
                  <button
                    key={widget.type}
                    onClick={() => onSelect(widget.type)}
                    className="flex flex-col text-left p-5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 hover:border-white/30 transition-all duration-300 group"
                  >
                    <div className="w-12 h-12 rounded-xl bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.5)] flex items-center justify-center mb-4 group-hover:scale-110 transition-transform shadow-inner">
                      <Icon className="text-[var(--text-primary)]" size={24} strokeWidth={1.5} />
                    </div>
                    <h3 className="font-bold text-[15px] text-[var(--text-primary)] mb-1">
                      {widget.title}
                    </h3>
                    <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed line-clamp-3">
                      {widget.description}
                    </p>
                  </button>
                );
              })}
            </div>
            
            <style>{`
              .custom-scrollbar::-webkit-scrollbar { width: 6px; }
              .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
              .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(var(--text-primary), 0.2); border-radius: 10px; }
            `}</style>
          </LiquidContainer>
        </div>
      )}
    </AnimatePresence>
  );
};