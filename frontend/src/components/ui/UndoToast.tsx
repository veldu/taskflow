// Ruta: /frontend/src/components/ui/UndoToast.tsx
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Undo2, X } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';

interface UndoToastProps {
  message: string;
  /** Duración en ms antes de auto-cerrarse */
  duration?: number;
  isSidebarOpen?: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  message,
  duration = 5000,
  isSidebarOpen = false,
  onUndo,
  onDismiss,
}) => {
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    const interval = 50; // update every 50ms
    const step = (interval / duration) * 100;

    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev - step;
        if (next <= 0) {
          clearInterval(timer);
          onDismiss();
          return 0;
        }
        return next;
      });
    }, interval);

    return () => clearInterval(timer);
  }, [duration, onDismiss]);

  return (
    <LiquidContainer
      initial={{ opacity: 0, y: 40, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.95 }}
      transition={{ type: 'spring', damping: 25, stiffness: 300 }}
      className={`
        fixed -translate-x-1/2 z-[200]
        transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]
        rounded-2xl min-w-[280px] max-w-[420px]
        shadow-[0_8px_32px_rgba(0,0,0,0.08)]
        !bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85)]
        ${isSidebarOpen ? 'left-[calc(50%+128px)]' : 'left-1/2'}
      `}
      style={{ bottom: '9rem' }}
      contentClassName="flex items-center gap-2.5 px-4 py-2"
    >
      {/* Mensaje */}
      <span className="flex-1 truncate text-[var(--text-primary)] text-[13px] font-medium">{message}</span>

      {/* Botón Deshacer */}
      <button
        onClick={onUndo}
        className="
          flex items-center gap-1.5 px-3 py-1.5 rounded-xl
          bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.15)]
          hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)]
          text-[var(--text-primary)] hover:opacity-90
          transition-all duration-200
          text-[12px] font-bold tracking-wide uppercase
          cursor-pointer shrink-0
        "
      >
        <Undo2 size={13} strokeWidth={2.5} />
        Deshacer
      </button>

      {/* Botón Cerrar */}
      <button
        onClick={onDismiss}
        className="
          p-1 rounded-lg
          hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.15)]
          text-[var(--text-secondary)] hover:text-[var(--text-primary)]
          transition-colors duration-200
          cursor-pointer
        "
      >
        <X size={14} strokeWidth={2} />
      </button>

      {/* Barra de progreso */}
      <div className="absolute bottom-0 left-4 right-4 h-[2px] rounded-full bg-[var(--text-secondary)]/10 overflow-hidden z-20">
        <motion.div
          className="h-full bg-[var(--text-secondary)]/40 rounded-full"
          style={{ width: `${progress}%` }}
          transition={{ duration: 0.05, ease: 'linear' }}
        />
      </div>
    </LiquidContainer>
  );
};
