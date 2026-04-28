import React from 'react';
import { motion } from 'framer-motion';
import type { WorkspaceEntitySearchResult } from '../../types/internalReference';

interface WorkspaceEntityResultListProps {
  results: WorkspaceEntitySearchResult[];
  highlightedIndex: number;
  itemRefs?: React.MutableRefObject<(HTMLButtonElement | null)[]>;
  onHover: (index: number) => void;
  onSelect: (result: WorkspaceEntitySearchResult) => void;
  emptyLabel?: string;
  className?: string;
}

export const WorkspaceEntityResultList: React.FC<WorkspaceEntityResultListProps> = ({
  results,
  highlightedIndex,
  itemRefs,
  onHover,
  onSelect,
  emptyLabel = 'No results found.',
  className,
}) => {
  if (results.length === 0) {
    return (
      <div className={className}>
        <div className="px-3 py-3 text-[12px] text-[var(--text-secondary)]">
          {emptyLabel}
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      {results.map((result, index) => {
        const Icon = result.icon;
        return (
          <motion.button
            key={`${result.kind}:${result.id}`}
            ref={(element) => {
              if (itemRefs) {
                itemRefs.current[index] = element;
              }
            }}
            type="button"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onMouseEnter={() => onHover(index)}
            onClick={() => onSelect(result)}
            className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all ${
              highlightedIndex === index
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-primary)] opacity-88 hover:bg-[rgba(255,255,255,0.08)]'
            }`}
            style={highlightedIndex === index
              ? {
                background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.16)',
                borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.38)',
              }
              : {
                borderColor: 'transparent',
              }}
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-[var(--text-primary)]"
                style={{
                  borderColor: highlightedIndex === index
                    ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.34)'
                    : 'rgba(255,255,255,0.08)',
                  background: highlightedIndex === index
                    ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)'
                    : 'rgba(255,255,255,0.03)',
                }}
              >
                <Icon size={14} strokeWidth={2.2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">
                  {result.primaryLabel}
                </span>
                <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                  {result.secondaryLabel}
                </span>
              </span>
            </span>
            <span className="shrink-0 rounded-full border px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]"
              style={{
                borderColor: highlightedIndex === index
                  ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.24)'
                  : 'rgba(255,255,255,0.08)',
                background: highlightedIndex === index
                  ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.08)'
                  : 'rgba(0,0,0,0.10)',
              }}
            >
              {result.kind}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
};
