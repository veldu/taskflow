import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';

interface AIStatusBannerProps {
  isSidebarOpen?: boolean;
  onOpenSettings: () => void;
}

export const AIStatusBanner: React.FC<AIStatusBannerProps> = ({
  isSidebarOpen = false,
  onOpenSettings,
}) => {
  return (
    <LiquidContainer
      className={`
        fixed top-[4.5rem] -translate-x-1/2 z-[220]
        w-[min(92vw,680px)] rounded-[1.4rem]
        shadow-[0_18px_42px_-18px_rgba(0,0,0,0.28)]
        !bg-[linear-gradient(135deg,rgba(146,64,14,0.9),rgba(146,64,14,0.72))]
        !border-white/15
        ${isSidebarOpen ? 'left-[calc(50%+128px)]' : 'left-1/2'}
      `}
      contentClassName="flex items-center gap-3 px-4 py-3.5"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-white">
        <AlertTriangle size={18} strokeWidth={2.2} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-white/70">
          Cloud mode incomplete
        </p>
        <p className="mt-1 text-[13px] font-medium leading-relaxed text-white/92">
          Cloud mode requires a valid API key and model configuration before AI actions can run.
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenSettings}
        className="rounded-full border border-white/18 bg-white/10 px-4 py-2 text-[12px] font-black uppercase tracking-[0.12em] text-white transition-colors hover:bg-white/16"
      >
        Open settings
      </button>
    </LiquidContainer>
  );
};
