import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Search } from 'lucide-react';
import { LiquidContainer } from '../../components/ui/LiquidContainer';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';
import type { WorkspaceEntitySearchResult } from '../../types/internalReference';
import { useWorkspaceEntitySearch } from './useWorkspaceEntitySearch';
import { WorkspaceEntityResultList } from './WorkspaceEntityResultList';

interface WorkspaceEntityPickerProps {
  workspaceId: string | null;
  isOpen: boolean;
  title?: string;
  placeholder?: string;
  onClose: () => void;
  onSelect: (result: WorkspaceEntitySearchResult) => void;
}

export const WorkspaceEntityPicker: React.FC<WorkspaceEntityPickerProps> = ({
  workspaceId,
  isOpen,
  title = 'Link internal item',
  placeholder = 'Search widgets, tasks, epics or events...',
  onClose,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const results = useWorkspaceEntitySearch(workspaceId, query, 12);
  const effectiveHighlightedIndex = results.length === 0 ? 0 : Math.min(highlightedIndex, results.length - 1);
  const resetPickerState = useCallback(() => {
    setQuery('');
    setHighlightedIndex(0);
  }, []);
  const handleClose = useCallback(() => {
    resetPickerState();
    onClose();
  }, [onClose, resetPickerState]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(0, 0);
    }, 30);

    return () => window.clearTimeout(timeoutId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (results.length > 0) {
          setHighlightedIndex((currentIndex) => (currentIndex + 1) % results.length);
        }
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (results.length > 0) {
          setHighlightedIndex((currentIndex) => (currentIndex === 0 ? results.length - 1 : currentIndex - 1));
        }
        return;
      }

      if (event.key === 'Enter') {
        const selected = results[effectiveHighlightedIndex] ?? results[0];
        if (!selected) {
          return;
        }

        event.preventDefault();
        resetPickerState();
        onSelect(selected);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [effectiveHighlightedIndex, handleClose, isOpen, onSelect, resetPickerState, results]);

  if (!isOpen) {
    return null;
  }

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[1250] flex items-center justify-center px-6"
        {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          onClick={handleClose}
          className="absolute inset-0 bg-[rgba(0,0,0,0.28)] backdrop-blur-[10px]"
        />

        <motion.section
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-[720px]"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        >
          <LiquidContainer
            className="overflow-hidden rounded-[28px] border shadow-[0_28px_90px_rgba(0,0,0,0.34)]"
            style={{
              background: 'var(--surface-1)',
              borderColor: 'var(--surface-border)',
            }}
          >
            <div className="border-b px-4 py-3" style={{ borderColor: 'var(--surface-border)' }}>
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">{title}</p>
            </div>

            <div className="flex items-center gap-3 border-b px-4 py-3" style={{ borderColor: 'var(--surface-border)' }}>
              <Search size={15} className="shrink-0 text-[var(--text-secondary)]" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setHighlightedIndex(0);
                }}
                placeholder={placeholder}
                className="w-full bg-transparent text-[14px] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
              />
            </div>

            <div className="max-h-[380px] overflow-y-auto py-2">
              <WorkspaceEntityResultList
                results={results}
                highlightedIndex={effectiveHighlightedIndex}
                onHover={setHighlightedIndex}
                onSelect={(result) => {
                  resetPickerState();
                  onSelect(result);
                }}
                emptyLabel={query.trim() ? 'No matching items found.' : 'Start typing to search the current workspace.'}
              />
            </div>
          </LiquidContainer>
        </motion.section>
      </div>
    </AnimatePresence>,
    document.body,
  );
};
