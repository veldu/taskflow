import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';
import { useWorkspaceOverlayScale, useWorkspaceOverlayZIndex } from '../../features/workspace/useWorkspaceOverlay';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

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
  overlayScale?: number;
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
  Icon,
  overlayScale,
}) => {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inheritedOverlayScale = useWorkspaceOverlayScale();
  const inheritedOverlayZIndex = useWorkspaceOverlayZIndex();
  const effectiveOverlayScale = overlayScale ?? inheritedOverlayScale;

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        confirmRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const semanticStyles = {
    danger: "text-red-500 bg-red-500/10",
    primary: "text-[var(--text-primary)] bg-white/20",
    warning: "text-amber-500 bg-amber-500/10",
  };

  // He eliminado las clases de focus:ring aquí
  const confirmBtnStyles = variant === 'danger' 
    ? "bg-red-500 hover:bg-red-600 text-white" 
    : "bg-[var(--text-primary)] text-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),1)] hover:opacity-90";

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 flex items-center justify-center p-6"
          style={{ zIndex: inheritedOverlayZIndex }}
          role="dialog"
          aria-modal="true"
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        >
          
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/10 backdrop-blur-[1.5px]" 
          />
          
          <div
            style={{
              transform: effectiveOverlayScale !== 1 ? `scale(${effectiveOverlayScale})` : undefined,
              transformOrigin: 'center center',
            }}
          >
            <LiquidContainer
              as="section"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", damping: 25, stiffness: 400 }}
              className="w-full max-w-[480px] p-6 rounded-[2rem] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.15)] !bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)]"
            >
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

                  <div className="flex gap-2 justify-end mt-6">
                    <button 
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl hover:bg-white/10 text-[var(--text-secondary)] font-bold text-[12px] transition-all focus:outline-none"
                    >
                      {cancelLabel}
                    </button>
                    <button 
                      ref={confirmRef}
                      onClick={onConfirm}
                      className={`px-5 py-2 rounded-xl font-bold text-[12px] transition-all shadow-md focus:outline-none ${confirmBtnStyles}`}
                    >
                      {confirmLabel}
                    </button>
                  </div>
                </div>
              </div>
            </LiquidContainer>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
