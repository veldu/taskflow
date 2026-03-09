import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';

interface AlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary' | 'warning';
  Icon?: LucideIcon;
}

export const AlertModal: React.FC<AlertModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = 'primary',
  Icon
}) => {
  
  // Colores de acento para el icono y el botón de acción
  const semanticStyles = {
    danger: "text-red-500 bg-red-500/10",
    primary: "text-[var(--text-primary)] bg-white/20",
    warning: "text-amber-500 bg-amber-500/10",
  };

  const confirmBtnStyles = variant === 'danger' 
    ? "bg-red-500 hover:bg-red-600 text-white" 
    : "bg-[var(--text-primary)] text-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),1)] hover:opacity-90";

  return (
    <AnimatePresence>
      {isOpen && (
        // Centrado absoluto eliminando el pt-[15vh] y usando items-center
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-6">
          
          {/* Overlay sutil (muy poco difuminado como pediste) */}
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/10 backdrop-blur-[1.5px]" 
          />
          
          {/* Tarjeta Rectangular */}
          <LiquidContainer
            as="section"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: "spring", damping: 25, stiffness: 400 }}
            // Ajustamos el max-w para que sea más horizontal y el padding para que no sea tan alto
            className="w-full max-w-[480px] p-6 rounded-[2rem] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.15)] !bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)]"
          >
            {/* Contenido en Flex Horizontal */}
            <div className="flex gap-5 items-start">
              {Icon && (
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${semanticStyles[variant]}`}>
                  <Icon size={22} strokeWidth={2.5} />
                </div>
              )}
              
              <div className="flex-1">
                <h3 className="text-[16px] font-bold text-[var(--text-primary)] tracking-tight">
                  {title}
                </h3>
                <p className="text-[13px] text-[var(--text-secondary)] mt-1 leading-relaxed font-medium opacity-80">
                  {description}
                </p>

                {/* Botones alineados a la derecha y con margen superior */}
                <div className="flex gap-2 justify-end mt-6">
                  <button 
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl hover:bg-white/10 text-[var(--text-secondary)] font-bold text-[12px] transition-all"
                  >
                    {cancelLabel}
                  </button>
                  <button 
                    onClick={onConfirm}
                    className={`px-5 py-2 rounded-xl font-bold text-[12px] transition-all shadow-md ${confirmBtnStyles}`}
                  >
                    {confirmLabel}
                  </button>
                </div>
              </div>
            </div>
          </LiquidContainer>
        </div>
      )}
    </AnimatePresence>
  );
};