import React from 'react';
import { FileText, LayoutPanelTop } from 'lucide-react';
import type { WorkspacePage } from '../../types/page';
import { cn } from '../../lib/utils';

interface PageTabsProps {
  pages: WorkspacePage[];
  activePageId: string | null;
  onSelectPage: (pageId: string) => void;
}

export const PageTabs: React.FC<PageTabsProps> = ({
  pages,
  activePageId,
  onSelectPage,
}) => {
  if (pages.length === 0) {
    return null;
  }

  return (
    <div className="absolute left-0 right-0 top-[56px] z-[65] flex justify-center px-6">
      <div
        className="flex max-w-[calc(100%-120px)] items-center gap-2 overflow-x-auto rounded-full border px-2 py-1.5 shadow-lg"
        style={{
          background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)',
          borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)',
          backdropFilter: 'blur(22px) saturate(1.08)',
          WebkitBackdropFilter: 'blur(22px) saturate(1.08)',
        }}
      >
        {pages.map((page) => {
          const isActive = page.id === activePageId;
          const Icon = page.kind === 'document' ? FileText : LayoutPanelTop;
          return (
            <button
              key={page.id}
              type="button"
              onClick={() => onSelectPage(page.id)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition',
                isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              )}
              style={isActive
                ? {
                  background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)',
                  borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.32)',
                }
                : {
                  background: 'rgba(255,255,255,0.04)',
                  borderColor: 'transparent',
                }}
            >
              <Icon size={14} />
              <span className="truncate">{page.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
