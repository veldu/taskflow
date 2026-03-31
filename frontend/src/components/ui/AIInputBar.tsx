// Ruta: /frontend/src/components/ui/AIInputBar.tsx
import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Globe, LoaderCircle, StickyNote, X } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';
import { GlassIconButton } from './GlassIconButton';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';

interface AIInputBarProps {
  isSidebarOpen: boolean;
  isVisible?: boolean;
  onSubmit?: (text: string) => Promise<{ unrecognizedMessage?: string | null } | void>;
}

const WIDGET_ICON_BY_TYPE = Object.fromEntries(
  WIDGET_CATALOG.map((widget) => [widget.type, widget.icon]),
);

const AIInputBarComponent: React.FC<AIInputBarProps> = ({ isSidebarOpen, isVisible = true, onSubmit }) => {
  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [unrecognizedInput, setUnrecognizedInput] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const unrecognizedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusedWidgetId = useWorkspaceUIStore((state) => state.focusedWidgetId);
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);

  const focusedWidgetType = useWorkspaceStore((state) => {
    if (!state.activeWorkspaceId || !focusedWidgetId) {
      return null;
    }

    return state.workspaces
      .find((workspace) => workspace.id === state.activeWorkspaceId)
      ?.widgets.find((widget) => widget.id === focusedWidgetId)
      ?.type ?? null;
  });

  const FocusedIcon = focusedWidgetType
    ? WIDGET_ICON_BY_TYPE[focusedWidgetType] || StickyNote
    : null;

  const handleSubmit = async () => {
    const trimmedValue = inputValue.trim();
    if (!trimmedValue || !onSubmit || isSubmitting) return;

    setInputValue('');
    setIsSubmitting(true);

    try {
      const result = await onSubmit(trimmedValue);
      if (result?.unrecognizedMessage) {
        setUnrecognizedInput(result.unrecognizedMessage);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
    if (inputRef.current) {
      inputRef.current.style.height = 'auto'; // Reset height bounds to recalculate scrollHeight
      // Capped at 4 lines (approx 72px max-height for text) + scroll
      inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 72)}px`;
    }
  };

  // Reset textarea height when it's totally clear (e.g. on submit)
  useEffect(() => {
    if (inputValue === '' && inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  }, [inputValue]);

  useEffect(() => {
    if (unrecognizedTimeoutRef.current) {
      clearTimeout(unrecognizedTimeoutRef.current);
      unrecognizedTimeoutRef.current = null;
    }

    if (!unrecognizedInput) return;

    unrecognizedTimeoutRef.current = setTimeout(() => {
      setUnrecognizedInput(null);
      unrecognizedTimeoutRef.current = null;
    }, 4000);

    return () => {
      if (unrecognizedTimeoutRef.current) {
        clearTimeout(unrecognizedTimeoutRef.current);
        unrecognizedTimeoutRef.current = null;
      }
    };
  }, [unrecognizedInput]);

  // Para que el input se foquee y no se superponga la UI
  useEffect(() => {
    // Podríamos enfocar al inicio si es necesario, o mantenerlo tranquilo
  }, []);

  return (
    <div
      className={`absolute z-[100] ${isSidebarOpen ? 'left-[calc(50%+128px)]' : 'left-1/2'} -translate-x-1/2 pointer-events-none transition-[left] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
      style={{ bottom: '2rem' }}
    >
      <AnimatePresence initial={false}>
        {isVisible ? (
          <motion.div
            key="ai-input-bar"
            initial={{ y: 28, scale: 0.985, opacity: 0 }}
            animate={{
              y: 0,
              scale: 1,
              opacity: 1,
              transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
            }}
            exit={{
              y: 104,
              scale: 0.99,
              opacity: 0,
              transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
            }}
            className="pointer-events-auto flex flex-col items-center gap-3"
            style={{ willChange: 'transform' }}
          >
            <AnimatePresence>
              {unrecognizedInput && (
                <LiquidContainer
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="w-[320px] sm:w-[420px] md:w-[520px] rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.08)]"
                  contentClassName="px-4 py-3"
                >
                  <p className="text-[13px] leading-relaxed font-medium text-[var(--text-primary)]">
                    {unrecognizedInput}
                  </p>
                </LiquidContainer>
              )}
            </AnimatePresence>

            <div className="flex items-end gap-3">
              <GlassIconButton
                size="md"
                isActive={Boolean(focusedWidgetId)}
                onClick={() => {
                  if (focusedWidgetId) {
                    setFocusedWidgetId(null);
                  }
                }}
              >
                {focusedWidgetId && FocusedIcon ? (
                  <div className="relative flex items-center justify-center">
                    <FocusedIcon size={18} strokeWidth={2.5} className="group-hover:opacity-0 transition-opacity duration-200" />
                    <X size={18} strokeWidth={2.5} className="absolute opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                  </div>
                ) : (
                  <Globe size={18} strokeWidth={2.5} className="group-hover:-translate-y-[2px] transition-transform duration-300" />
                )}
              </GlassIconButton>

              <LiquidContainer
                className="flex min-h-[44px] h-auto rounded-[22px] w-[400px] sm:w-[500px] md:w-[600px] shadow-lg flex-shrink-0"
                contentClassName="w-full h-full px-5 py-[12px] flex items-center gap-3"
              >
                <AnimatePresence initial={false}>
                  {isSubmitting && (
                    <div className="flex items-center justify-center text-[var(--text-secondary)]">
                      <LoaderCircle size={14} strokeWidth={2.4} className="animate-spin" />
                    </div>
                  )}
                </AnimatePresence>

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={inputValue}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  placeholder="Describe your needs..."
                  className="w-full bg-transparent border-none outline-none text-[var(--text-primary)] placeholder-[var(--text-secondary)] text-[14px] font-medium focus:ring-0 resize-none overflow-y-auto custom-scrollbar"
                  style={{ height: '20px', lineHeight: '20px' }}
                />
              </LiquidContainer>

              <GlassIconButton
                size="md"
                onClick={handleSubmit}
                disabled={isSubmitting}
              >
                <ArrowUp size={18} strokeWidth={2.5} className="group-hover:translate-y-[-2px] transition-transform duration-300" />
              </GlassIconButton>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

export const AIInputBar = React.memo(AIInputBarComponent);
