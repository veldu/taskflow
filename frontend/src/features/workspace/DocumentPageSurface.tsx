import React from 'react';
import type { WorkspacePage } from '../../types/page';

interface DocumentPageSurfaceProps {
  page: WorkspacePage;
}

export const DocumentPageSurface: React.FC<DocumentPageSurfaceProps> = ({ page }) => {
  return (
    <div className="relative h-full w-full overflow-hidden px-10 pb-10 pt-24">
      <div
        className="mx-auto flex h-full w-full max-w-[980px] flex-col overflow-hidden rounded-[28px] border shadow-[0_28px_90px_rgba(0,0,0,0.24)]"
        style={{
          background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.16)',
          borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)',
          backdropFilter: 'blur(24px) saturate(1.08)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.08)',
        }}
      >
        <div
          className="border-b px-8 py-6"
          style={{ borderColor: 'rgba(255,255,255,0.08)' }}
        >
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
            Document Page
          </p>
          <h1 className="mt-2 text-[30px] font-black tracking-[-0.03em] text-[var(--text-primary)]">
            {page.title}
          </h1>
        </div>

        <div className="flex flex-1 items-center justify-center px-8 py-10">
          <div className="max-w-[520px] text-center">
            <p className="text-[22px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              This document surface is ready.
            </p>
            <p className="mt-3 text-[14px] leading-relaxed text-[var(--text-secondary)]">
              Pages, navigation and persistence are already in place. The full document editor will plug into this page kind later without changing the workspace model again.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
