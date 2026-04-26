import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';

interface ErrorToastProps {
  message: string;
  onDismiss: () => void;
}

export const ErrorToast: React.FC<ErrorToastProps> = ({
  message,
  onDismiss,
}) => {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[4.5rem] z-[240] flex justify-center px-4">
      <LiquidContainer
        initial={{ opacity: 0, y: -18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -12, scale: 0.97 }}
        transition={{ type: 'spring', damping: 24, stiffness: 320 }}
        className="
          pointer-events-auto w-[min(92vw,520px)] rounded-[1.4rem]
          shadow-[0_18px_42px_-18px_rgba(0,0,0,0.28)]
          !bg-[linear-gradient(135deg,rgba(190,24,93,0.82),rgba(127,29,29,0.78))]
          !border-white/15
        "
        contentClassName="flex items-start gap-3 px-4 py-3.5"
      >
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-white">
          <AlertTriangle size={18} strokeWidth={2.2} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-white/70">
            Sync error
          </p>
          <p className="mt-1 text-[13px] font-medium leading-relaxed text-white/92">
            {message}
          </p>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onDismiss}
          className="shrink-0 rounded-xl p-2 text-white/72 transition-colors duration-200 hover:bg-white/10 hover:text-white"
        >
          <X size={15} strokeWidth={2.2} />
        </motion.button>
      </LiquidContainer>
    </div>
  );
};
