// Ruta: /frontend/src/components/ui/WidgetContainer.tsx
import React, { forwardRef, useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { cn } from '../../lib/utils'; 

interface WidgetContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  onClose?: () => void;
  onMinimize?: () => void;
  onPointerDownHeader?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onTitleChange?: (title: string) => void | Promise<void>;
  hasSettings?: boolean;
  settingsContent?: React.ReactNode;
  settingsLabel?: string;
  emptySettingsMessage?: string;
}

export const WidgetContainer = forwardRef<HTMLDivElement, WidgetContainerProps>(
  ({
    title,
    children,
    className,
    style,
    onClose,
    onMinimize,
    onPointerDownHeader,
    onTitleChange,
    hasSettings = false,
    settingsContent,
    settingsLabel = 'Widget Settings',
    emptySettingsMessage = 'No settings available for this widget.',
    ...props
  }, ref) => {
    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const [draftTitle, setDraftTitle] = useState(title);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);

    useEffect(() => {
      if (!isEditingTitle) {
        setDraftTitle(title);
      }
    }, [isEditingTitle, title]);

    useEffect(() => {
      if (!hasSettings) {
        setIsSettingsOpen(false);
      }
    }, [hasSettings]);

    const commitTitle = () => {
      const trimmedTitle = draftTitle.trim();
      setIsEditingTitle(false);
      setDraftTitle(trimmedTitle || title);

      if (!trimmedTitle || trimmedTitle === title) {
        return;
      }

      void onTitleChange?.(trimmedTitle);
    };

    return (
      <div
        ref={ref}
        style={style}
        className={cn(
          "flex flex-col h-full rounded-[1.5rem] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)] backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.05)] overflow-hidden select-none",
          className
        )}
        {...props}
      >
        {/* HEADER */}
        <div 
          onPointerDown={isEditingTitle ? undefined : onPointerDownHeader}
          className={cn(
            "drag-handle relative flex items-center justify-between px-4 py-3 border-b border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]",
            isEditingTitle ? "cursor-text" : "cursor-grab active:cursor-grabbing",
          )}
        >
          {/* ... resto del código del header (botones rojo, amarillo, verde, título) ... */}
          <div className="flex w-14 shrink-0 gap-1.5 group">
            <button 
                onClick={(e) => { e.stopPropagation(); onClose?.(); }} 
                className="w-3 h-3 rounded-full bg-red-500/80 hover:bg-red-500 transition-colors shadow-sm" 
            />
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onMinimize?.();
              }}
              className="w-3 h-3 rounded-full bg-yellow-400/80 opacity-85 shadow-sm transition-colors hover:bg-yellow-400"
              aria-label="Minimize widget"
              title="Minimize widget"
            />
            <div className="w-3 h-3 rounded-full bg-[var(--text-secondary)] opacity-20" />
          </div>
          <div className="flex min-w-0 flex-1 justify-center px-2">
            {isEditingTitle ? (
              <input
                autoFocus
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitTitle();
                    return;
                  }

                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setDraftTitle(title);
                    setIsEditingTitle(false);
                  }
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="w-full max-w-[12rem] border-none bg-transparent px-2 py-0 text-center text-[10px] font-black uppercase tracking-[0.15em] text-[var(--text-secondary)] opacity-100 outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setDraftTitle(title);
                  setIsEditingTitle(true);
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="max-w-[12rem] truncate rounded px-2 py-0 text-[10px] font-black uppercase tracking-[0.15em] text-[var(--text-secondary)] opacity-80 transition-opacity hover:opacity-100"
                title="Click to rename"
              >
                {title}
              </button>
            )}
          </div>
          <div className="w-14 shrink-0" />
          {hasSettings ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setIsSettingsOpen((current) => !current);
              }}
              onPointerDown={(event) => event.stopPropagation()}
              className="absolute right-4 top-1/2 -translate-y-1/2 rounded-lg border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] p-1.5 text-[var(--text-secondary)] opacity-85 transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] hover:opacity-100"
              title={settingsLabel}
              aria-label={settingsLabel}
            >
              <Settings2 size={14} />
            </button>
          ) : null}
        </div>

        {/* CONTENIDO */}
        <div 
          className="relative flex-1 overflow-auto p-4 cursor-default text-[var(--text-primary)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {isSettingsOpen && hasSettings ? (
            <div className="h-full">
              {settingsContent ?? (
                <div
                  className="flex h-full items-center justify-center rounded-[1.5rem] border border-dashed p-6 text-center text-sm text-[var(--text-secondary)]"
                  style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
                >
                  {emptySettingsMessage}
                </div>
              )}
            </div>
          ) : (
            children
          )}
        </div>
        
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-40 pointer-events-none" />
      </div>
    );
  }
);

WidgetContainer.displayName = "WidgetContainer";
