import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';

interface FloatingFeedbackPillProps {
  message: string | null;
  messageKey?: string | number | null;
  isSidebarOpen: boolean;
  isInputBarVisible: boolean;
  onDismiss: () => void;
}

function calcAutoHideMs(message: string): number {
  const ms = (message.length / 20) * 1000;
  return Math.min(Math.max(ms, 4000), 12000);
}

export const FloatingFeedbackPill: React.FC<FloatingFeedbackPillProps> = ({
  message,
  messageKey,
  isSidebarOpen,
  isInputBarVisible,
  onDismiss,
}) => {
  useEffect(() => {
    if (!message) return;

    const timeoutId = window.setTimeout(onDismiss, calcAutoHideMs(message));
    return () => window.clearTimeout(timeoutId);
  }, [message, messageKey, onDismiss]);

  return (
    <div
      className={`absolute z-[105] ${isSidebarOpen ? 'left-[calc(50%+128px)]' : 'left-1/2'} -translate-x-1/2 pointer-events-none transition-[left,bottom] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
      style={{ bottom: isInputBarVisible ? '6.35rem' : '2.75rem' }}
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {message ? (
          <motion.div
            key={messageKey ?? message}
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="pointer-events-auto"
          >
            <LiquidContainer
              className="w-[320px] rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.08)] sm:w-[420px] md:w-[520px]"
              contentClassName="px-4 py-3"
            >
              <div className="flex items-start gap-3">
                <p className="flex-1 text-[13px] font-medium leading-relaxed text-[var(--text-primary)]">
                  {message}
                </p>
                <button
                  onClick={onDismiss}
                  className="mt-0.5 flex-shrink-0 flex items-center justify-center w-5 h-5 rounded-full bg-[var(--bg-tertiary)] hover:bg-[var(--bg-quaternary)] transition-colors"
                  aria-label="Cerrar"
                >
                  <X size={10} strokeWidth={2.5} className="text-[var(--text-secondary)]" />
                </button>
              </div>
            </LiquidContainer>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
